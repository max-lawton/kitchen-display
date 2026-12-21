// Headlines from the RSS or Atom feeds listed in config.json.
import { XMLParser } from 'fast-xml-parser';
import { download } from '../../server/fetch.js';

const MOST = 30;
const parser = new XMLParser({ processEntities: false, parseTagValue: false });
const list = (value) => (value === undefined ? [] : [value].flat());

const symbols = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', hellip: '…', ndash: '–', mdash: '—', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”' };
const decode = (text) => text.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (whole, name) => {
  if (name[0] !== '#') return symbols[name.toLowerCase()] ?? whole;
  const number = /^#x/i.test(name) ? parseInt(name.slice(2), 16) : Number(name.slice(1));
  return number > 0 && number <= 0x10ffff ? String.fromCodePoint(number) : whole;
});
// Some feeds encode twice and leave tags such as <em> in titles.
const clean = (title) => decode(decode(String(title?.['#text'] ?? title ?? ''))).replace(/<\/?[a-z][^>]*>/gi, '').replace(/\s+/g, ' ').trim();

/** Returns the feed's own name and its items, or no items when the text isn't a feed. */
function parseFeed(text) {
  let feed;
  try {
    feed = parser.parse(text);
  } catch {
    feed = {};
  }
  return {
    title: clean(feed.rss?.channel?.title ?? feed.feed?.title ?? feed['rdf:RDF']?.channel?.title),
    items: list(feed.rss?.channel?.item ?? feed.feed?.entry ?? feed['rdf:RDF']?.item),
  };
}

/** Finds the feed for an address typed on the phone, such as "theverge.com" or a feed's own link. */
export async function findFeed(text) {
  const address = /^https?:\/\//i.test(text) ? text : `https://${text}`;
  if (!URL.canParse(address) || !new URL(address).hostname.includes('.')) throw new Error('type a website, such as theverge.com');
  const page = await download(address, { what: 'That site', timeoutSeconds: 10 });
  const html = await page.text();
  const isFeed = (found) => found.items.length > 0;
  const named = (found, url) => ({ name: (found.title || new URL(url).hostname.replace(/^www\./, '')).slice(0, 40), url });

  const direct = parseFeed(html);
  if (isFeed(direct)) return named(direct, page.url);
  // Sites point to their feeds with a <link> tag.
  const links = (html.match(/<link\b[^>]*>/gi) ?? []).filter((tag) => /application\/(rss|atom)\+xml/i.test(tag));
  for (const tag of links.slice(0, 3)) {
    const href = /\bhref\s*=\s*["']?([^"'\s>]+)/i.exec(tag)?.[1];
    if (!href || !URL.canParse(decode(href), page.url)) continue;
    const url = new URL(decode(href), page.url).href;
    const found = await download(url, { what: 'That feed', timeoutSeconds: 10 }).then((res) => res.text()).then(parseFeed).catch(() => null);
    if (found && isFeed(found)) return named(found, url);
  }
  throw new Error("couldn't find a news feed there. Try searching the web for the site's name and \"RSS\"");
}

async function readFeed({ name, url }) {
  const res = await download(url, { what: `The news feed "${name}"` });
  const { items } = parseFeed(await res.text());
  if (!items.length) throw new Error(`The news feed "${name}" has no headlines. Check that its address is an RSS feed`);
  return items.map((item) => ({ title: clean(item.title), source: name })).filter((item) => item.title);
}

export default {
  async load({ settings }) {
    const feeds = settings.feeds ?? [];
    const results = await Promise.allSettled(feeds.map(readFeed));
    const failed = results.filter((result) => result.status === 'rejected').map((result) => result.reason.message);
    if (feeds.length && failed.length === feeds.length) throw new Error(failed.join('. '));
    failed.forEach((message) => console.error(`news: ${message}`));

    // Take turns: the top story from each feed, then the second from each, and so on.
    const lists = results.filter((result) => result.status === 'fulfilled').map((result) => result.value);
    const headlines = [];
    const seen = new Set();
    for (let i = 0; headlines.length < MOST && lists.some((items) => i < items.length); i += 1) {
      for (const items of lists) {
        const key = items[i]?.title.toLowerCase();
        if (!key || seen.has(key)) continue;
        seen.add(key);
        headlines.push(items[i]);
      }
    }
    return { headlines, problem: failed.join('. ') || undefined };
  },
};
