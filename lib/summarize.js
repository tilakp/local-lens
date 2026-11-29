// Turn a thread into text, split it to fit the model context, and run Ollama.

const CHARS_PER_TOKEN = 3.5; // Safe estimate. Real English text is closer to 4.
const OUTPUT_RESERVE_TOKENS = 2048;

export function formatHeader(thread) {
  let s = `Title: ${thread.title}\nURL: ${thread.url}\n`;
  if (thread.body) s += `\n${thread.body}\n`;
  return s;
}

// One block per top-level comment with all its replies.
export function formatCommentBlocks(comments) {
  const blocks = [];
  for (const c of comments) {
    const score = c.score == null ? '' : ` (${c.score})`;
    const line = `${'  '.repeat(c.depth)}- ${c.author}${score}: ${c.text.replace(/\s*\n\s*/g, ' ')}`;
    if (c.depth === 0 || !blocks.length) blocks.push([]);
    blocks[blocks.length - 1].push(line);
  }
  return blocks.map((b) => b.join('\n'));
}

// Group blocks into chunks of at most maxChars. A block that is too large on
// its own is split by lines.
export function chunkBlocks(blocks, maxChars) {
  const chunks = [];
  let cur = '';
  const push = (text) => {
    if (cur && cur.length + text.length + 1 > maxChars) {
      chunks.push(cur);
      cur = '';
    }
    cur += (cur ? '\n' : '') + text;
  };
  for (const block of blocks) {
    if (block.length <= maxChars) {
      push(block);
    } else {
      for (const line of block.split('\n')) push(line.slice(0, maxChars));
    }
  }
  if (cur) chunks.push(cur);
  return chunks;
}

export function budgetChars(numCtx, promptText) {
  const promptTokens = promptText.length / CHARS_PER_TOKEN;
  return Math.floor((numCtx - OUTPUT_RESERVE_TOKENS - promptTokens) * CHARS_PER_TOKEN);
}

// Prompts for a free-form question about the page. Long pages are split, the
// question runs on each part, and the final call merges the partial answers.
// partChars keeps parts small (about 3K tokens): in tests, small models found
// about twice as many items in a list question with small parts.
export function askPrompts(question) {
  const rules =
    'Answer the question using only the page content in the user message. ' +
    'If the question asks to find, list, or extract items, give every matching item, ' +
    'one per line, and do not skip any. If the content has no answer, say so.';
  return {
    prompt: `${rules}\n\nQuestion: ${question}`,
    chunkPrompt:
      `${rules}\nThe content is one part of a longer page. Answer only from this part. ` +
      `A later step combines the answers from all parts.\n\nQuestion: ${question}`,
    partChars: 3000 * CHARS_PER_TOKEN,
  };
}

// Streams one chat call. Returns the full reply text.
export async function chat({ fetch, settings, system, user, onToken, signal }) {
  const res = await fetch(`${settings.ollamaUrl}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal,
    body: JSON.stringify({
      model: settings.model,
      stream: true,
      think: false, // Thinking models (Gemma 4, Qwen 3.5) are much slower with it on.
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
      options: { num_ctx: settings.numCtx, temperature: 0.3 },
    }),
  });
  if (res.status === 403) {
    throw new Error(
      'Ollama refused the request (HTTP 403). Allow the extension origin: ' +
        'launchctl setenv OLLAMA_ORIGINS "chrome-extension://*" and restart Ollama.'
    );
  }
  if (!res.ok) throw new Error(`Ollama error: HTTP ${res.status} ${await res.text()}`);

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  let out = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    const lines = buf.split('\n');
    buf = lines.pop();
    for (const line of lines) {
      if (!line.trim()) continue;
      const msg = JSON.parse(line);
      if (msg.error) throw new Error(`Ollama: ${msg.error}`);
      const t = msg.message?.content || '';
      if (t) {
        out += t;
        onToken?.(t);
      }
    }
  }
  return out;
}

// Main entry. onStatus gets progress text; onToken gets the final answer as
// it streams.
export async function summarize({ fetch, settings, profile, thread, onStatus, onToken, signal }) {
  const header = formatHeader(thread);
  const blocks = thread.comments.length
    ? formatCommentBlocks(thread.comments)
    : [thread.body]; // plain page: the body is the content
  const headerForChunks = thread.comments.length ? header : `Title: ${thread.title}\nURL: ${thread.url}\n`;

  const maxPart = settings.partChars || Infinity;
  const finalBudget = Math.min(maxPart, budgetChars(settings.numCtx, profile.prompt + headerForChunks));
  const allText = blocks.join('\n');

  if (allText.length <= finalBudget) {
    onStatus?.('Writing summary…');
    return chat({ fetch, settings, system: profile.prompt, user: `${headerForChunks}\n${allText}`, onToken, signal });
  }

  // Too long: summarize each chunk into notes, then summarize the notes.
  const chunkBudget = Math.min(maxPart, budgetChars(settings.numCtx, settings.chunkPrompt + headerForChunks));
  const chunks = chunkBlocks(blocks, chunkBudget);
  const notes = [];
  for (let i = 0; i < chunks.length; i++) {
    onStatus?.(`Reading part ${i + 1} of ${chunks.length}…`);
    notes.push(
      await chat({ fetch, settings, system: settings.chunkPrompt, user: `${headerForChunks}\n${chunks[i]}`, signal })
    );
  }
  onStatus?.('Writing summary from all parts…');
  const user =
    `${headerForChunks}\nThe content was too long to read at once. ` +
    `Below are notes from ${chunks.length} parts of it. Treat them as the content. Remove duplicates.\n\n` +
    notes.map((n, i) => `### Part ${i + 1}\n${n}`).join('\n\n');
  return chat({ fetch, settings, system: profile.prompt, user, onToken, signal });
}
