// Shows a Google Photos album through its sharing link.
//
// Google's official Photos API can't read your existing albums, so this reads the album's public
// web page instead. Google may change that page without notice. If it does, the pictures already
// saved in cache/photos keep showing, and readAlbum() below is the part to fix.
import { mkdir, readdir, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { download } from '../../server/fetch.js';

const what = 'The Google Photos album link';

/** Returns [{ id, url, added }] in album order. The page holds up to about 300 photos. */
async function readAlbum(link) {
  const page = await (await download(link, { what })).text();
  for (const [, json] of page.matchAll(/AF_initDataCallback\(\{key: 'ds:\d+'.*?data:(.*?), sideChannel: \{\}\}\);<\/script>/gs)) {
    let items;
    try {
      items = JSON.parse(json)?.[1];
    } catch {
      continue;
    }
    if (!Array.isArray(items)) continue;
    const photos = items
      .map((item) => ({ id: item?.[0], url: item?.[1]?.[0], added: item?.[5] ?? 0 }))
      .filter(({ id, url }) => /^[\w-]+$/.test(id) && /^https:\/\/lh3\.googleusercontent\.com\/[\w/-]+$/.test(url));
    if (photos.length) return photos;
  }
  throw new Error(`${what} opened, but no photos were found. Check that the album has photos and link sharing is on`);
}

/** Saves new photos to the folder, removes ones that left the album, and returns the file names. */
export async function syncAlbum(link, folder, maxPhotos) {
  const album = await readAlbum(link);
  // Over the limit, keep the photos that were added to the album most recently.
  const newest = new Set([...album].sort((a, b) => b.added - a.added).slice(0, maxPhotos));
  const wanted = album.filter((photo) => newest.has(photo));

  await mkdir(folder, { recursive: true });
  const saved = new Set(await readdir(folder));
  const queue = wanted.filter((photo) => !saved.has(`${photo.id}.jpg`));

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
      } catch (err) {
        console.error(`photos: ${err.message}; trying again at the next refresh`);
      }
    }
  }
  await Promise.all(Array.from({ length: 4 }, worker));

  const names = wanted.map((photo) => `${photo.id}.jpg`).filter((name) => saved.has(name));
  if (!names.length) throw new Error("None of the album's photos could be downloaded");
  const keep = new Set(names);
  for (const name of await readdir(folder)) {
    if (!keep.has(name)) await rm(path.join(folder, name), { force: true });
  }
  return names;
}
