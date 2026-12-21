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

async function readFeed({ name, url }) {
  const res = await download(url, { what: `The news feed "${name}"` });
  let feed;
  try {
    feed = parser.parse(await res.text());
  } catch {
    feed = {};
  }
  const items = list(feed.rss?.channel?.item ?? feed.feed?.entry ?? feed['rdf:RDF']?.item);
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
