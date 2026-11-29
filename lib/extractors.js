// Load a full discussion thread. Each extractor returns:
// { title, url, body, comments: [{ author, score, text, depth }] }
// Comments are in thread order (depth-first), so replies follow their parent.

export function htmlToText(html) {
  return (html || '')
    .replace(/<p>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<a [^>]*href="([^"]*)"[^>]*>.*?<\/a>/gi, '$1')
    .replace(/<[^>]+>/g, '')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&#x2F;/g, '/')
    .replace(/&gt;/g, '>')
    .replace(/&lt;/g, '<')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .trim();
}

// ---------- Hacker News ----------
// The Algolia API returns the whole comment tree in one request, including
// comments that the HN site puts on "More" pages.

export function hnItemId(url) {
  const m = /[?&]id=(\d+)/.exec(url);
  return m ? m[1] : null;
}

export async function extractHackerNews(url, { fetch, maxComments }) {
  const id = hnItemId(url);
  if (!id) throw new Error('No Hacker News item id in the URL.');
  const res = await fetch(`https://hn.algolia.com/api/v1/items/${id}`);
  if (!res.ok) throw new Error(`Hacker News API error: HTTP ${res.status}`);
  const item = await res.json();

  const comments = [];
  const walk = (nodes, depth) => {
    for (const n of nodes || []) {
      if (comments.length >= maxComments) return;
      if (n.text && n.author) {
        comments.push({ author: n.author, score: n.points, text: htmlToText(n.text), depth });
      }
      walk(n.children, depth + 1);
    }
  };
  walk(item.children, 0);

  return {
    title: item.title || `Hacker News item ${id}`,
    url: item.url || url,
    body: htmlToText(item.text),
    comments,
  };
}

// ---------- Reddit ----------
// The .json endpoint returns the first part of the tree plus "more" stubs.
// We expand the stubs with /api/morechildren (max 100 ids per request).

export function redditPostId(url) {
  const m = /\/comments\/([a-z0-9]+)/i.exec(url);
  return m ? m[1] : null;
}

const MAX_MORE_REQUESTS = 30;

export async function extractReddit(url, { fetch, maxComments }) {
  const id = redditPostId(url);
  if (!id) throw new Error('No Reddit post id in the URL.');
  const base = 'https://www.reddit.com';
  // Send the user's Reddit cookies, as the page itself does. Reddit often
  // blocks requests without a normal browser session.
  const get = (u) => fetch(u, { credentials: 'include' });
  const res = await get(`${base}/comments/${id}.json?limit=500&depth=12&raw_json=1`);
  if (!res.ok) throw new Error(`Reddit error: HTTP ${res.status}`);
  const [postListing, commentListing] = await res.json();
  const post = postListing.data.children[0].data;

  // Collect comments in a flat map, then rebuild the tree at the end, because
  // "more" results arrive as a flat list with parent ids.
  const byId = new Map();
  const childIds = new Map(); // parent fullname -> [child fullname]
  const moreIds = [];

  const add = (thing) => {
    if (thing.kind === 'more') {
      // count > 0 with no children is a "continue this thread" link. Skip it.
      moreIds.push(...(thing.data.children || []));
      return;
    }
    if (thing.kind !== 't1') return;
    const d = thing.data;
    const name = `t1_${d.id}`;
    if (byId.has(name)) return;
    byId.set(name, { author: d.author, score: d.score, text: d.body });
    if (!childIds.has(d.parent_id)) childIds.set(d.parent_id, []);
    childIds.get(d.parent_id).push(name);
    const replies = d.replies && d.replies.data ? d.replies.data.children : [];
    replies.forEach(add);
  };
  commentListing.data.children.forEach(add);

  let requests = 0;
  while (moreIds.length && byId.size < maxComments && requests < MAX_MORE_REQUESTS) {
    const batch = moreIds.splice(0, 100);
    requests++;
    const r = await get(
      `${base}/api/morechildren.json?api_type=json&raw_json=1&limit_children=false` +
        `&link_id=t3_${id}&children=${batch.join(',')}`
    );
    if (!r.ok) break;
    const things = (await r.json()).json?.data?.things || [];
    things.forEach(add);
  }

  const comments = [];
  const walk = (parent, depth) => {
    for (const name of childIds.get(parent) || []) {
      if (comments.length >= maxComments) return;
      const c = byId.get(name);
      if (c.text && c.text !== '[deleted]' && c.text !== '[removed]') {
        comments.push({ ...c, depth });
      }
      walk(name, depth + 1);
    }
  };
  walk(`t3_${id}`, 0);

  return {
    title: post.title,
    url: post.url,
    body: post.selftext || '',
    comments,
  };
}

// ---------- Any page ----------
// Runs inside the tab. Prefers the main content element. Uses <article> only
// when there is exactly one, because list pages often wrap each item in one.
export function readPageInTab() {
  const articles = document.querySelectorAll('article');
  const root =
    document.querySelector('main, [role="main"]') || (articles.length === 1 ? articles[0] : document.body);
  return { title: document.title, url: location.href, body: root.innerText, comments: [] };
}

// ---------- Amazon reviews ----------
// Runs inside the tab. On the "all reviews" page it presses the page's own
// "Show 10 more reviews" button until no more load, then reads every review.
// On the product page it reads the reviews that the page shows.
export async function readAmazonReviewsInTab(maxReviews) {
  const clean = (el) => (el ? el.textContent.replace(/\s+/g, ' ').trim() : '');
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const count = () => document.querySelectorAll('[data-hook="review"]').length;

  for (let i = 0; i < 100 && count() < maxReviews; i++) {
    const btn = document.querySelector('[data-hook="show-more-button"]');
    if (!btn) break;
    const before = count();
    btn.click();
    for (let t = 0; t < 40 && count() === before; t++) await sleep(250);
    if (count() === before) break;
    await sleep(500); // Do not load pages faster than a person would.
  }

  const seen = new Set();
  const comments = [];
  for (const r of document.querySelectorAll('[data-hook="review"]')) {
    if (seen.has(r.id) || comments.length >= maxReviews) continue;
    seen.add(r.id);
    const stars = parseFloat(clean(r.querySelector('[data-hook="review-star-rating"], [data-hook="cmps-review-star-rating"]')));
    const titleEl = r.querySelector('[data-hook="review-title"], [data-hook="reviewTitle"]')?.cloneNode(true);
    titleEl?.querySelectorAll('i, .a-icon-alt').forEach((e) => e.remove());
    const title = clean(titleEl);
    const body = clean(r.querySelector('[data-hook="review-body"], [data-hook="reviewRichContentContainer"]')).replace(/\s*Read more$/, '');
    const verified = !!r.querySelector('[data-hook="avp-badge"], [data-hook="avp-badge-linkless"]');
    const helpfulText = clean(r.querySelector('[data-hook="helpful-vote-statement"]'));
    const helpful = /^one/i.test(helpfulText) ? '1' : (helpfulText.match(/^[\d,]+/) || [''])[0];
    const meta = [stars ? `${stars}★` : '', verified ? 'verified' : '', helpful ? `${helpful} helpful` : '']
      .filter(Boolean).join(', ');
    comments.push({
      author: clean(r.querySelector('.a-profile-name')) || 'Anonymous',
      score: meta || null,
      text: title ? `${title}. ${body}` : body,
      depth: 0,
    });
  }

  const rating = document.querySelector('#acrPopover')?.getAttribute('title');
  const total = clean(document.querySelector('#acrCustomerReviewText, [data-hook="cr-filter-info-review-rating-count"]'));
  const onReviewsPage = /\/(product-reviews|portal\/customer-reviews)\//.test(location.pathname);
  return {
    title: clean(document.querySelector('#productTitle, [data-hook="product-link"]')) || document.title,
    url: location.href,
    body: [rating && `Average rating: ${rating}`, total && `Ratings: ${total}`, `Reviews below: ${comments.length}`]
      .filter(Boolean).join('\n'),
    comments,
    hint: onReviewsPage ? '' : 'This page shows only some reviews. Open "See more reviews" and summarize again to read all of them.',
  };
}
