import test from 'node:test';
import assert from 'node:assert/strict';
import { formatCommentBlocks, chunkBlocks, budgetChars, askPrompts } from '../lib/summarize.js';
import { htmlToText, hnItemId, redditPostId } from '../lib/extractors.js';
import { renderMarkdown } from '../lib/markdown.js';
import { DEFAULT_SETTINGS, findProfile } from '../lib/defaults.js';

test('comment blocks group replies under top-level comment', () => {
  const blocks = formatCommentBlocks([
    { author: 'a', score: 5, text: 'one\ntwo', depth: 0 },
    { author: 'b', score: null, text: 'reply', depth: 1 },
    { author: 'c', score: 1, text: 'next', depth: 0 },
  ]);
  assert.deepEqual(blocks, ['- a (5): one two\n  - b: reply', '- c (1): next']);
});

test('chunks stay under the limit and keep all text', () => {
  const blocks = ['a'.repeat(40), 'b'.repeat(40), 'c'.repeat(150) + '\n' + 'd'.repeat(30)];
  const chunks = chunkBlocks(blocks, 100);
  assert.ok(chunks.every((c) => c.length <= 100));
  assert.equal(chunks.join('').replace(/\n/g, '').length, 40 + 40 + 100 + 30);
});

test('budget leaves room for prompt and output', () => {
  assert.ok(budgetChars(32768, 'x'.repeat(3500)) < (32768 - 2048) * 3.5);
});

test('html to text', () => {
  assert.equal(htmlToText('it&#x27;s<p>a <a href="https://x.io">x</a> &amp; b'), "it's\na https://x.io & b");
});

test('ids from urls', () => {
  assert.equal(hnItemId('https://news.ycombinator.com/item?id=123&p=2'), '123');
  assert.equal(redditPostId('https://old.reddit.com/r/x/comments/abc12/title/'), 'abc12');
});

test('profiles match the right sites', () => {
  const p = (u) => findProfile(DEFAULT_SETTINGS.profiles, u).id;
  assert.equal(p('https://news.ycombinator.com/item?id=1'), 'hackernews');
  assert.equal(p('https://news.ycombinator.com/news'), 'page');
  assert.equal(p('https://www.reddit.com/r/a/comments/b/c/'), 'reddit');
  assert.equal(p('https://old.reddit.com/r/a/comments/b/c/'), 'reddit');
  assert.equal(p('https://example.com'), 'page');
  assert.equal(p('https://www.amazon.com/Some-Name/dp/B0BSHF7WHW/ref=x'), 'amazon');
  assert.equal(p('https://www.amazon.co.uk/dp/B0BSHF7WHW'), 'amazon');
  assert.equal(p('https://www.amazon.com/product-reviews/B0BSHF7WHW?filterByStar=one_star'), 'amazon');
  assert.equal(p('https://www.amazon.com/portal/customer-reviews/B0BSHF7WHW/ref=x'), 'amazon');
  assert.equal(p('https://www.amazon.com/s?k=laptop'), 'page');
});

test('markdown escapes html and renders lists', () => {
  const html = renderMarkdown('## Hi\n- **x** <img src=x onerror=alert(1)>\n- [l](javascript:alert(1))');
  assert.ok(html.includes('<h3>Hi</h3>'));
  assert.ok(html.includes('<strong>x</strong> &lt;img'));
  assert.ok(!html.includes('<a'));
});

test('ask prompts include the question in both steps', () => {
  const { prompt, chunkPrompt } = askPrompts('List all book titles');
  assert.ok(prompt.endsWith('Question: List all book titles'));
  assert.ok(chunkPrompt.includes('one part of a longer page') && chunkPrompt.endsWith('Question: List all book titles'));
});

// ---------- Saved settings keep only changes ----------
import { toChanges, applyChanges, isEdited } from '../lib/defaults.js';

test('no saved settings gives the defaults', () => {
  assert.deepEqual(applyChanges(undefined), DEFAULT_SETTINGS);
  assert.deepEqual(applyChanges(toChanges(DEFAULT_SETTINGS)), DEFAULT_SETTINGS);
});

test('edits are kept, unedited prompts follow the code', () => {
  const full = structuredClone(DEFAULT_SETTINGS);
  full.model = 'gemma4:12b';
  full.profiles[0].prompt = 'My HN prompt';
  const changes = toChanges(full);
  assert.deepEqual(changes.values, { model: 'gemma4:12b' });
  assert.deepEqual(changes.profileEdits, { hackernews: { prompt: 'My HN prompt' } });
  assert.ok(!JSON.stringify(changes).includes(DEFAULT_SETTINGS.profiles[1].prompt), 'unedited prompts are not stored');
  const loaded = applyChanges(changes);
  assert.equal(loaded.profiles[0].prompt, 'My HN prompt');
  assert.equal(loaded.profiles[1].prompt, DEFAULT_SETTINGS.profiles[1].prompt);
  assert.ok(isEdited(loaded.profiles[0]) && !isEdited(loaded.profiles[1]));
});

test('a new built-in profile appears before the catch-all', () => {
  const full = structuredClone(DEFAULT_SETTINGS);
  full.profiles = full.profiles.filter((p) => p.id !== 'amazon'); // saved before Amazon existed
  full.profiles.splice(2, 0, { id: 'p1', name: 'Mine', match: '^https://x\\.com/', extractor: 'page', prompt: 'x' });
  const changes = toChanges(full, { migrating: true });
  const ids = applyChanges(changes).profiles.map((p) => p.id);
  assert.deepEqual(ids, ['hackernews', 'reddit', 'p1', 'amazon', 'page']);
});

test('removed built-in profiles stay removed, custom order is kept', () => {
  const full = structuredClone(DEFAULT_SETTINGS);
  full.profiles = [full.profiles[1], full.profiles[0], full.profiles[3]]; // drop amazon, swap first two
  const ids = applyChanges(toChanges(full)).profiles.map((p) => p.id);
  assert.deepEqual(ids, ['reddit', 'hackernews', 'page']);
});

test('an old full copy converts to changes only', () => {
  const old = structuredClone(DEFAULT_SETTINGS); // version 1 stored everything
  old.profiles[2].prompt = 'My Amazon prompt';
  const loaded = applyChanges(old);
  assert.equal(loaded.profiles[2].prompt, 'My Amazon prompt');
  const changes = toChanges(loaded);
  assert.deepEqual(Object.keys(changes.profileEdits), ['amazon']);
  assert.deepEqual(changes.values, {});
});

// ---------- Font test scoring ----------
import { rankFonts, FONTS } from '../lib/fonts.js';

test('fastest font wins, wrong answers do not count', () => {
  const runs = [
    { trials: [{ font: 'lexend', wpm: 300, correct: true }, { font: 'literata', wpm: 400, correct: false }, { font: 'atkinson', wpm: 250, correct: true }] },
    { trials: [{ font: 'lexend', wpm: 280, correct: true }, { font: 'literata', wpm: 260, correct: true }, { font: 'atkinson', wpm: 270, correct: true }] },
  ];
  const r = rankFonts(runs);
  assert.deepEqual(r.map((f) => [f.font, f.wpm, f.missed]), [['lexend', 290, 0], ['literata', 260, 1], ['atkinson', 260, 0]]);
  assert.equal(rankFonts([{ trials: [{ font: 'lexend', wpm: 300, correct: false }] }])[0].wpm, null);
  assert.equal(rankFonts([{ trials: [{ font: 'lexend', wpm: 3000, correct: true }] }])[0].wpm, null, 'skimming does not count');
  assert.equal(rankFonts([{ trials: [{ font: 'lexend', wpm: 20, correct: true }] }])[0].wpm, null, 'interrupted does not count');
});

test('default font and settings keys exist', () => {
  assert.ok(FONTS[DEFAULT_SETTINGS.font]);
  assert.ok(DEFAULT_SETTINGS.textSize >= 13 && DEFAULT_SETTINGS.textSize <= 21);
});
