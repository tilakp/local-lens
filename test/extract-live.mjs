// Usage: node test/extract-live.mjs <thread url>
import { extractHackerNews, extractReddit } from '../lib/extractors.js';
import { formatCommentBlocks, chunkBlocks, budgetChars } from '../lib/summarize.js';
const url = process.argv[2];
const fn = url.includes('reddit.com') ? extractReddit : extractHackerNews;
const t = await fn(url, { fetch, maxComments: 2000 });
const blocks = formatCommentBlocks(t.comments);
const chars = blocks.join('\n').length;
console.log({ title: t.title, comments: t.comments.length, topLevel: blocks.length, chars,
  chunksAt32k: chunkBlocks(blocks, budgetChars(32768, 'x'.repeat(2000))).length });
console.log(blocks[0].slice(0, 400));
