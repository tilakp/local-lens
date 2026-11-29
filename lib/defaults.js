// Default settings. The user can change all of these on the options page.

const DISCUSSION_PROMPT = `You read an online discussion: a post and its comments.
Comments are indented by reply depth. Each line is: - author (score): text

Write the result in Markdown with these sections:

## TL;DR
Two or three sentences: what the post is about and the general mood of the discussion.

## Main debates
For each of the 3 to 5 most discussed topics, write:
### <topic>
- **Left view:** the most extreme position on one side.
- **Right view:** the most extreme position on the opposite side.
- **Neutral view:** the balanced or factual middle position.

If a topic is political, "left" and "right" mean the political left and right.
If it is not political, use them for the two opposite extremes of the debate, and name what each side stands for.

## Facts and insights
Useful facts, first-hand experience, and links that commenters shared.

## Consensus
Points that most commenters agree on.

Rules:
- Use only what the comments say. Do not add your own opinion.
- Quote short phrases and give the author, like: "quote" (username).
- If no commenter takes a side, write "Not represented".`;

const PAGE_PROMPT = `Summarize the web page below in Markdown:

## TL;DR
Two or three sentences.

## Key points
Five to eight bullet points with the most important facts and claims.

## Caveats
Claims that are weak, one-sided, or not supported by evidence on the page.

Use only the page content. Do not add your own opinion.`;

const REVIEWS_PROMPT = `You read customer reviews of a product.
The first lines give the overall rating. Then each line is: - reviewer (stars, verified, helpful votes): title. text
The reviews can be a sample, so use the overall rating for proportions.

Write the result in Markdown with these sections:

## TL;DR
Two or three sentences: what the product is and whether buyers are happy with it.

## Main themes
For each of the 3 to 5 most mentioned aspects (for example quality, size, battery, support):
### <aspect>
- **Negative view:** the strongest complaint.
- **Positive view:** the strongest praise.
- **Neutral view:** the balanced view, and about how many reviewers are on each side.

## Common problems
Defects and failures that more than one reviewer reports, with how long after purchase if given.

## Who should buy it, and who should not

## Review quality
Signs of fake or paid reviews, such as many short 5-star reviews, unverified purchases, or "received free". Write "None seen" if there are none.

Rules:
- Use only what the reviews say. Do not add your own opinion.
- Quote short phrases and give the reviewer, like: "quote" (name).
- Give more weight to verified reviews and reviews with many helpful votes.`;

// Used when a thread is too long for one model call. Each part is reduced to
// notes, then the profile prompt runs on the combined notes.
const CHUNK_PROMPT = `You read one part of a longer online discussion or set of customer reviews. A later step merges your notes with notes from the other parts.

Write compact bullet notes:
- Each topic that is discussed, with the opinions on it: the most extreme view on each side and the neutral view. Keep short quotes.
- Useful facts, first-hand experience, and links.

End every bullet with the usernames of the commenters who said it, in parentheses, like: (alice, bob).
Do not use headings. Do not write an introduction or a conclusion. Do not add your own opinion.`;

export const DEFAULT_SETTINGS = {
  ollamaUrl: 'http://localhost:11434',
  model: 'gemma4:e4b',
  numCtx: 32768,
  maxComments: 2000,
  font: 'atkinson', // key in lib/fonts.js
  textSize: 15, // px
  chunkPrompt: CHUNK_PROMPT,
  // First profile whose "match" regex matches the page URL is used.
  profiles: [
    {
      id: 'hackernews',
      name: 'Hacker News discussion',
      match: '^https://news\\.ycombinator\\.com/item\\?id=\\d+',
      extractor: 'hackernews',
      prompt: DISCUSSION_PROMPT,
    },
    {
      id: 'reddit',
      name: 'Reddit discussion',
      match: '^https://(www\\.|old\\.|new\\.)?reddit\\.com/r/[^/]+/comments/',
      extractor: 'reddit',
      prompt: DISCUSSION_PROMPT,
    },
    {
      id: 'amazon',
      name: 'Amazon reviews',
      match: '^https://(www\\.)?amazon\\.[a-z.]+/(.*/)?(dp|gp/product|product-reviews|portal/customer-reviews)/[A-Z0-9]{10}',
      extractor: 'amazon',
      prompt: REVIEWS_PROMPT,
    },
    {
      id: 'page',
      name: 'Any web page',
      match: '.*',
      extractor: 'page',
      prompt: PAGE_PROMPT,
    },
  ],
};

// ---------- Saved settings ----------
// Storage keeps only the user's changes, not a full copy. Settings are the
// defaults above with those changes on top. So when a default prompt is
// improved or a profile is added in code, users get it, and their own edits
// stay.

const VALUE_KEYS = ['ollamaUrl', 'model', 'numCtx', 'maxComments', 'font', 'textSize', 'chunkPrompt'];
const PROFILE_KEYS = ['name', 'match', 'extractor', 'prompt'];

export function defaultProfile(id) {
  return DEFAULT_SETTINGS.profiles.find((p) => p.id === id);
}

// True when a built-in profile differs from its default.
export function isEdited(profile) {
  const d = defaultProfile(profile.id);
  return !!d && PROFILE_KEYS.some((k) => profile[k] !== d[k]);
}

// Full settings -> the changes to store.
export function toChanges(full, { migrating = false } = {}) {
  const values = {};
  for (const k of VALUE_KEYS) {
    if (full[k] !== undefined && full[k] !== DEFAULT_SETTINGS[k]) values[k] = full[k];
  }
  const profiles = full.profiles || DEFAULT_SETTINGS.profiles;
  const profileEdits = {};
  const customProfiles = [];
  for (const p of profiles) {
    const d = defaultProfile(p.id);
    if (!d) {
      customProfiles.push(p);
      continue;
    }
    const edit = {};
    for (const k of PROFILE_KEYS) if (p[k] !== d[k]) edit[k] = p[k];
    if (Object.keys(edit).length) profileEdits[p.id] = edit;
  }
  const ids = new Set(profiles.map((p) => p.id));
  return {
    version: 2,
    values,
    profileEdits,
    customProfiles,
    // An old full copy can lack profiles that were added later. Those are new,
    // not removed.
    removedProfiles: migrating ? [] : DEFAULT_SETTINGS.profiles.map((p) => p.id).filter((id) => !ids.has(id)),
    profileOrder: profiles.map((p) => p.id),
  };
}

// Stored changes -> full settings.
export function applyChanges(stored) {
  if (!stored) return structuredClone(DEFAULT_SETTINGS);
  const c = stored.version === 2 ? stored : toChanges(stored, { migrating: true });
  const removed = new Set(c.removedProfiles || []);
  const edits = c.profileEdits || {};
  const all = [
    ...DEFAULT_SETTINGS.profiles.filter((p) => !removed.has(p.id)).map((p) => ({ ...p, ...edits[p.id] })),
    ...(c.customProfiles || []),
  ];
  const byId = new Map(all.map((p) => [p.id, p]));
  const order = (c.profileOrder || []).filter((id) => byId.has(id));
  const profiles = order.map((id) => byId.get(id));
  // Profiles that are not in the saved order are new built-in ones. Put each
  // before the first catch-all profile, so the catch-all does not hide it.
  for (const p of all) {
    if (order.includes(p.id)) continue;
    const catchAll = profiles.findIndex((q) => q.match === '.*');
    profiles.splice(catchAll === -1 ? profiles.length : catchAll, 0, p);
  }
  return { ...structuredClone(DEFAULT_SETTINGS), ...c.values, profiles };
}

export async function loadSettings() {
  const stored = await chrome.storage.local.get('settings');
  return applyChanges(stored.settings);
}

export async function saveSettings(settings) {
  await chrome.storage.local.set({ settings: toChanges(settings) });
}

export function findProfile(profiles, url) {
  return profiles.find((p) => {
    try {
      return new RegExp(p.match).test(url);
    } catch {
      return false;
    }
  });
}
