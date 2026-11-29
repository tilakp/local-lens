import { loadSettings, findProfile } from './lib/defaults.js';
import { extractHackerNews, extractReddit, readPageInTab, readAmazonReviewsInTab } from './lib/extractors.js';
import { summarize, askPrompts } from './lib/summarize.js';
import { renderMarkdown } from './lib/markdown.js';
import { applyReadingStyle } from './lib/fonts.js';

const $ = (id) => document.getElementById(id);
const results = new Map(); // url -> last result, kept while the panel is open
let settings;
let tab;
let controller = null;
let current = null; // { question, title, md }

const EMPTY_TEXT = {
  hackernews: 'Get the left, right, and neutral views of this discussion.',
  reddit: 'Get the left, right, and neutral views of this discussion.',
  amazon: 'Get the negative, positive, and neutral views from the reviews.',
  page: 'Get the key points of this page.',
};

const CHIPS = {
  hackernews: ['What do most people agree on?', 'List all tools and links mentioned', 'Which comments have first-hand experience?'],
  reddit: ['What do most people agree on?', 'List all products and links mentioned', 'What advice is given?'],
  amazon: ['What breaks first?', 'Is it worth the price?', 'Who should not buy this?'],
  page: ['Explain it simply', 'List all names and links', 'What is missing or one-sided?'],
};

// Bullets like "**Left view:** ..." get the icon's color for that view.
const VIEWS = [
  [/^(left|negative)\b/i, 'left'],
  [/^(neutral|balanced)\b/i, 'neutral'],
  [/^(right|positive)\b/i, 'right'],
];

function setStatus(text, isError = false) {
  $('status').textContent = text;
  $('status').className = isError ? 'error' : '';
}

function setBusy(busy) {
  document.body.classList.toggle('busy', busy);
  $('run').hidden = busy;
  $('stop').hidden = !busy;
  $('ask').disabled = busy;
}

function renderOutput(md) {
  const out = $('output');
  out.innerHTML = renderMarkdown(md);
  for (const li of out.querySelectorAll('li')) {
    const first = li.firstElementChild;
    if (first?.tagName !== 'STRONG' || !li.textContent.startsWith(first.textContent)) continue;
    const view = VIEWS.find(([re]) => re.test(first.textContent));
    if (view) li.dataset.view = view[1];
  }
}

function showResult(r) {
  current = r;
  $('result').hidden = !r;
  if (!r) return;
  $('resultQuestion').hidden = !r.question;
  $('resultQuestion').textContent = r.question || '';
  $('resultTitle').textContent = r.title;
  $('copy').hidden = !r.md;
  renderOutput(r.md);
  setStatus(r.status || '');
}

function selectedProfile() {
  return settings.profiles.find((p) => p.id === $('profile').value);
}

function updateHints() {
  const kind = selectedProfile()?.extractor || 'page';
  $('emptyText').textContent = EMPTY_TEXT[kind];
  $('chips').innerHTML = '';
  for (const text of CHIPS[kind]) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = text;
    b.onclick = () => {
      $('question').value = text;
      autosize();
      $('question').focus();
    };
    $('chips').append(b);
  }
}

async function refresh() {
  settings = await loadSettings();
  applyReadingStyle(settings);
  [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const url = tab?.url || '';
  const detected = findProfile(settings.profiles, url);
  $('profile').innerHTML = '';
  for (const p of settings.profiles) $('profile').add(new Option(p.name, p.id, false, p === detected));
  updateHints();
  if (!controller) showResult(results.get(url) || null);
}

async function extract(profile) {
  const opts = { fetch, maxComments: settings.maxComments };
  if (profile.extractor === 'hackernews') return extractHackerNews(tab.url, opts);
  if (profile.extractor === 'reddit') return extractReddit(tab.url, opts);
  if (profile.extractor === 'amazon') {
    setStatus('Loading all reviews…');
    const [{ result }] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: readAmazonReviewsInTab,
      args: [settings.maxComments],
    });
    return result;
  }
  const [{ result }] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: readPageInTab });
  return result;
}

// question: undefined for Summarize, or the user's question for Ask.
async function run(question) {
  const pageProfile = selectedProfile();
  let profile = pageProfile;
  let runSettings = settings;
  if (question) {
    const { prompt, chunkPrompt, partChars } = askPrompts(question);
    profile = { ...pageProfile, prompt };
    runSettings = { ...settings, chunkPrompt, partChars };
  }
  const url = tab.url;
  const r = { question, title: tab.title || url, md: '', status: '' };
  showResult(r);
  controller = new AbortController();
  setBusy(true);
  let loaded = false;
  const status = (s, isError) => {
    r.status = s;
    if (current === r) setStatus(s, isError);
  };
  try {
    status('Loading page content…');
    const thread = await extract(profile);
    loaded = true;
    r.title = thread.title || r.title;
    if (current === r) $('resultTitle').textContent = r.title;
    const noun = profile.extractor === 'amazon' ? 'reviews' : 'comments';
    let what = thread.comments.length ? `${thread.comments.length} ${noun}` : `${thread.body.length} characters`;
    if (thread.hint) what += `. ${thread.hint}`;
    status(`${what} · loaded`);
    const start = Date.now();
    await summarize({
      fetch,
      settings: runSettings,
      profile,
      thread,
      signal: controller.signal,
      onStatus: (s) => status(`${what} · ${s}`),
      onToken: (t) => {
        r.md += t;
        if (current === r) {
          renderOutput(r.md);
          $('copy').hidden = false;
        }
      },
    });
    status(`${what} · ${settings.model} · ${Math.round((Date.now() - start) / 1000)} s`);
    results.set(url, r);
  } catch (e) {
    if (e.name === 'AbortError') status('Stopped.');
    else if (loaded && e instanceof TypeError && /fetch/i.test(e.message)) {
      status(`Cannot connect to Ollama at ${settings.ollamaUrl}. Is it running?`, true);
    } else status(e.message, true);
  } finally {
    controller = null;
    setBusy(false);
  }
}

// ---------- Ask drawer ----------
function autosize() {
  const q = $('question');
  q.style.height = 'auto';
  q.style.height = `${q.scrollHeight + 2}px`;
}

function setAsk(open) {
  $('askPanel').classList.toggle('open', open);
  $('askPanel').inert = !open;
  $('askToggle').classList.toggle('active', open);
  $('askToggle').setAttribute('aria-expanded', String(open));
  if (open) setTimeout(() => $('question').focus(), 120);
}

function submitAsk() {
  const q = $('question').value.trim();
  if (!q || controller) return;
  setAsk(false); // give the answer the room
  run(q);
}

$('askToggle').addEventListener('click', () => setAsk(!$('askPanel').classList.contains('open')));
$('askForm').addEventListener('submit', (e) => {
  e.preventDefault();
  submitAsk();
});
$('question').addEventListener('input', autosize);
$('question').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
    e.preventDefault();
    submitAsk();
  }
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && $('askPanel').classList.contains('open')) setAsk(false);
});

// ---------- Other controls ----------
$('run').addEventListener('click', () => run());
$('stop').addEventListener('click', () => controller?.abort());
$('profile').addEventListener('change', updateHints);
$('options').addEventListener('click', () => chrome.runtime.openOptionsPage());
$('copy').addEventListener('click', async () => {
  await navigator.clipboard.writeText(current?.md || '');
  $('copy').title = 'Copied';
  $('copy').classList.add('active');
  setTimeout(() => {
    $('copy').title = 'Copy as Markdown';
    $('copy').classList.remove('active');
  }, 1200);
});

chrome.tabs.onActivated.addListener(refresh);
chrome.tabs.onUpdated.addListener((id, info) => {
  if (id === tab?.id && info.url) refresh();
});
chrome.storage.onChanged.addListener(refresh);
refresh();
