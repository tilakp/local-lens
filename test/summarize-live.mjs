// Usage: node test/summarize-live.mjs <hn thread url> [model] [numCtx]
// Set QUESTION="..." to test Ask instead of Summarize.
// Runs the same code as the side panel, with Node's fetch.
import { DEFAULT_SETTINGS } from '../lib/defaults.js';
import { extractHackerNews } from '../lib/extractors.js';
import { summarize, askPrompts } from '../lib/summarize.js';
const [url, model = DEFAULT_SETTINGS.model, numCtx = DEFAULT_SETTINGS.numCtx] = process.argv.slice(2);
const settings = { ...DEFAULT_SETTINGS, model, numCtx: Number(numCtx) };
let profile = settings.profiles[0];
if (process.env.QUESTION) {
  const { prompt, chunkPrompt, partChars } = askPrompts(process.env.QUESTION);
  profile = { ...profile, prompt };
  Object.assign(settings, { chunkPrompt, partChars });
}
const t0 = Date.now();
const thread = await extractHackerNews(url, { fetch, maxComments: settings.maxComments });
console.error(`${thread.comments.length} comments: ${thread.title}`);
await summarize({ fetch, settings, profile, thread,
  onStatus: (s) => console.error(`[${Math.round((Date.now() - t0) / 1000)}s] ${s}`),
  onToken: (t) => process.stdout.write(t) });
console.error(`\n[${Math.round((Date.now() - t0) / 1000)}s] done`);
