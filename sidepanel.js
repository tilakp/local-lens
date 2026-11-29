import { loadSettings, findProfile } from './lib/defaults.js';
import { extractHackerNews, extractReddit, readPageInTab, readAmazonReviewsInTab } from './lib/extractors.js';
import { summarize, askPrompts } from './lib/summarize.js';
import { renderMarkdown } from './lib/markdown.js';

const $ = (id) => document.getElementById(id);
const results = new Map(); // url -> rendered HTML, kept while the panel is open
let settings;
let tab;
let controller = null;

function setStatus(text, isError = false) {
  $('status').textContent = text;
  // While a run is active, the status shows a pulsing dot.
  $('status').className = isError ? 'error' : controller ? 'busy' : '';
}

async function refresh() {
  settings = await loadSettings();
  [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const url = tab?.url || '';
  const detected = findProfile(settings.profiles, url);
  $('profile').innerHTML = '';
  for (const p of settings.profiles) {
    const opt = new Option(p.name, p.id, false, p === detected);
    $('profile').add(opt);
  }
  $('model').textContent = settings.model;
  if (!controller) {
    $('output').innerHTML = results.get(url) || '';
    setStatus('');
  }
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
  const pageProfile = settings.profiles.find((p) => p.id === $('profile').value);
  let profile = pageProfile;
  let runSettings = settings;
  if (question) {
    const { prompt, chunkPrompt, partChars } = askPrompts(question);
    profile = { ...pageProfile, prompt };
    runSettings = { ...settings, chunkPrompt, partChars };
  }
  const url = tab.url;
  controller = new AbortController();
  $('run').hidden = true;
  $('ask').disabled = true;
  $('stop').hidden = false;
  $('output').innerHTML = '';
  let text = '';
  let loaded = false;
  try {
    setStatus('Loading page content…');
    const thread = await extract(profile);
    loaded = true;
    const noun = profile.extractor === 'amazon' ? 'reviews' : 'comments';
    let what = thread.comments.length ? `${thread.comments.length} ${noun}` : `${thread.body.length} characters`;
    if (thread.hint) what += `. ${thread.hint}`;
    setStatus(`Loaded ${what}.`);
    const start = Date.now();
    await summarize({
      fetch,
      settings: runSettings,
      profile,
      thread,
      signal: controller.signal,
      onStatus: (s) => setStatus(`${what} · ${s}`),
      onToken: (t) => {
        text += t;
        $('output').innerHTML = renderMarkdown(text);
      },
    });
    setStatus(`${what} · done in ${Math.round((Date.now() - start) / 1000)} s`);
    if (!question) results.set(url, $('output').innerHTML);
  } catch (e) {
    if (e.name === 'AbortError') setStatus('Stopped.');
    else if (loaded && e instanceof TypeError && /fetch/i.test(e.message)) {
      setStatus(`Cannot connect to Ollama at ${settings.ollamaUrl}. Is it running?`, true);
    } else setStatus(e.message, true);
  } finally {
    controller = null;
    $('status').classList.remove('busy');
    $('run').hidden = false;
    $('ask').disabled = false;
    $('stop').hidden = true;
  }
}

$('run').addEventListener('click', () => run());
$('askForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const q = $('question').value.trim();
  if (q && !controller) run(q);
});
$('stop').addEventListener('click', () => controller?.abort());
$('options').addEventListener('click', (e) => {
  e.preventDefault();
  chrome.runtime.openOptionsPage();
});
chrome.tabs.onActivated.addListener(refresh);
chrome.tabs.onUpdated.addListener((id, info) => {
  if (id === tab?.id && info.url) refresh();
});
chrome.storage.onChanged.addListener(refresh);
refresh();
