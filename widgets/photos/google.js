// Shows Google Photos albums through their sharing links.
//
// Google's official Photos API can't read your existing albums, so this reads the album's public
// web page instead. Google may change that page without notice. If it does, the pictures already
// saved in cache/photos keep showing, and readAlbum() below is the part to fix.
import { createHash } from 'node:crypto';
import { mkdir, readdir, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { download } from '../../server/fetch.js';

const toPhotos = (items) => items
  .map((item) => ({ id: item?.[0], url: item?.[1]?.[0], added: item?.[5] ?? 0 }))
  .filter(({ id, url }) => /^[\w-]+$/.test(id) && /^https:\/\/lh3\.googleusercontent\.com\/[\w/-]+$/.test(url));

/** Returns every photo in the album as [{ id, url, added }], in album order. */
async function readAlbum(link, what) {
  const res = await download(link, { what });
  const page = await res.text();
  let photos = [];
  let next = null; // where the following page starts
  for (const [, json] of page.matchAll(/AF_initDataCallback\(\{key: 'ds:\d+'.*?data:(.*?), sideChannel: \{\}\}\);<\/script>/gs)) {
    let data;
    try {
      data = JSON.parse(json);
    } catch {
      continue;
    }
    if (!Array.isArray(data?.[1])) continue;
    photos = toPhotos(data[1]);
    next = data[2];
    if (photos.length) break;
  }
  if (!photos.length) throw new Error(`${what} opened, but no photos were found. Check that the album has photos and link sharing is on`);

  // The page starts with 300 photos. Ask for the rest the way the page does when you scroll.
  const address = new URL(res.url);
  const album = address.pathname.split('/').pop();
  const key = address.searchParams.get('key');
  const found = new Set(photos.map((photo) => photo.id));
  try {
    while (next) {
      const request = [[['snAcKc', JSON.stringify([album, next, null, key]), null, 'generic']]];
      const answer = await download('https://photos.google.com/_/PhotosUi/data/batchexecute?rpcids=snAcKc', {
        what,
        method: 'POST',
        body: new URLSearchParams({ 'f.req': JSON.stringify(request) }),
      });
      const line = (await answer.text()).split('\n').find((text) => text.includes('"wrb.fr"'));
      const data = JSON.parse(JSON.parse(line)[0][2]);
      const more = toPhotos(data[1] ?? []).filter((photo) => !found.has(photo.id));
      if (!more.length) break;
      more.forEach((photo) => found.add(photo.id));
      photos.push(...more);
      next = data[2];
    }
  } catch (err) {
    console.error(`photos: read only the first ${photos.length} photos of an album (${err.message})`);
  }
  return photos;
}

const DAY = 24 * 60 * 60 * 1000;
const scramble = (text) => createHash('sha256').update(text).digest('hex');

/**
 * Picks which photos to keep from an album with more than the limit. In album order, that is the
 * ones added most recently. When shuffling, a fifth are the ones added most recently and the rest
 * come from the whole album, with a fifth of those replaced every day until all have had a turn.
 */
export function choosePhotos(album, limit, shuffle, now = Date.now()) {
  if (album.length <= limit) return album;
  const byNewest = [...album].sort((a, b) => b.added - a.added);
  const recent = byNewest.slice(0, shuffle ? Math.ceil(limit / 5) : limit);
  const chosen = new Set(recent);
  const others = byNewest.slice(recent.length)
    .map((photo) => [scramble(photo.id), photo])
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([, photo]) => photo);
  const count = limit - recent.length;
  const start = Math.floor(now / DAY) * Math.ceil(count / 5);
  for (let i = 0; i < count; i += 1) chosen.add(others[(start + i) % others.length]);
  return album.filter((photo) => chosen.has(photo));
}

/** Saves new photos to the folder, removes ones that left the album, and returns the file names. */
async function syncAlbum(link, what, folder, { limit, shuffle, onProgress }) {
  const album = await readAlbum(link, what);
  const wanted = choosePhotos(album, limit, shuffle);

  await mkdir(folder, { recursive: true });
  const saved = new Set(await readdir(folder));
  const queue = wanted.filter((photo) => !saved.has(`${photo.id}.jpg`));

  const ready = () => wanted.map((photo) => `${photo.id}.jpg`).filter((name) => saved.has(name));
  if (queue.length) onProgress(ready());

  async function worker() {
    for (let photo = queue.shift(); photo; photo = queue.shift()) {
      const file = path.join(folder, `${photo.id}.jpg`);
      try {
        // Big enough for a 1080p screen, much smaller than the original.
        const res = await download(`${photo.url}=w2048-h2048`, { what: 'A photo' });
        if (!res.headers.get('content-type')?.startsWith('image/')) throw new Error('A photo was not a picture');
        await writeFile(`${file}.part`, Buffer.from(await res.arrayBuffer()));
        await rename(`${file}.part`, file);
        saved.add(`${photo.id}.jpg`);
        onProgress(ready());
      } catch (err) {
        console.error(`photos: ${err.message}; trying again at the next refresh`);
      }
    }
  }
  await Promise.all(Array.from({ length: 4 }, worker));

  const names = ready();
  if (!names.length) throw new Error(`${what} opened, but none of its photos could be downloaded`);
  const keep = new Set(names);
  for (const name of await readdir(folder)) {
    if (!keep.has(name)) await rm(path.join(folder, name), { force: true });
  }
  return names;
}

/** The albums in .env: GOOGLE_PHOTOS_ALBUM, then GOOGLE_PHOTOS_ALBUM_2, _3 and so on. */
export function albumLinks(env) {
  const number = (name) => Number(/_(\d+)$/.exec(name)?.[1] ?? 0);
  const names = Object.keys(env)
    .filter((name) => /^GOOGLE_PHOTOS_ALBUM(_\d+)?$/.test(name) && env[name].trim())
    .sort((a, b) => number(a) - number(b));
  const links = new Map(); // link -> name
  const repeats = [];
  for (const name of names) {
    const link = env[name].trim();
    if (links.has(link)) repeats.push(`${name} has the same link as ${links.get(link)}`);
    else links.set(link, name);
  }
  return { albums: [...links].map(([link, name]) => ({ link, name })), repeats };
}

const FEWEST_TO_SHOW = 20; // while downloading, wait for this many before showing them
const PROGRESS_EVERY = 60_000;

/**
 * Updates every album and returns { photos, problems }, with photos as paths inside the folder.
 * An album that can't be read keeps the photos it already has, and doesn't hold up the others.
 * The first download can take minutes, so onProgress gets the photos that are ready along the way.
 */
export async function syncAlbums(albums, folder, { limit, shuffle, onProgress }) {
  const ready = new Map(); // album folder -> its photo files
  for (const { link } of albums) {
    const album = scramble(link).slice(0, 12);
    const files = await readdir(path.join(folder, album)).catch(() => []);
    ready.set(album, files.filter((file) => file.endsWith('.jpg')));
  }
  const photos = () => [...ready].flatMap(([album, files]) => files.map((file) => `${album}/${file}`));

  let reported = 0;
  const problems = [];
  for (const { link, name } of albums) {
    const album = scramble(link).slice(0, 12);
    try {
      const files = await syncAlbum(link, `The album link ${name}`, path.join(folder, album), {
        limit,
        shuffle,
        onProgress(sofar) {
          if (Date.now() - reported < PROGRESS_EVERY) return;
          ready.set(album, sofar);
          if (photos().length < FEWEST_TO_SHOW) return;
          reported = Date.now();
          onProgress(photos());
        },
      });
      ready.set(album, files);
    } catch (err) {
      problems.push(err.message);
    }
  }
  if (problems.length === albums.length) throw new Error(problems.join('. '));

  // Once everything has loaded, clear out albums that are no longer in .env.
  if (!problems.length) {
    for (const entry of await readdir(folder)) {
      if (!ready.has(entry)) await rm(path.join(folder, entry), { recursive: true, force: true });
    }
  }
  problems.forEach((problem) => console.error(`photos: ${problem}`));
  return { photos: photos(), problems };
}
