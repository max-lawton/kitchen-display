// Pictures come from the Google Photos albums in .env. Without any, they come from the photos
// folder, and if that is empty too, from the sample pictures.
import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { albumLinks, syncAlbums } from './google.js';

const here = import.meta.dirname;
const isPicture = (name) => /\.(jpe?g|png|webp|gif|avif)$/i.test(name) && !name.startsWith('.');

export default {
  async load({ settings, env, cacheFolder, publish }) {
    const { albums, repeats } = albumLinks(env);
    if (albums.length) {
      const result = (photos, problems = []) => ({
        photos: photos.map((photo) => `/cache/photos/${photo}`),
        problem: [...repeats, ...problems].join('. ') || undefined,
      });
      const { photos, problems } = await syncAlbums(albums, cacheFolder, {
        limit: settings.maxPhotos ?? 100,
        shuffle: Boolean(settings.shuffle),
        onProgress: (sofar) => publish(result(sofar)),
      });
      return result(photos, problems);
    }
    const names = (await readdir(path.join(here, '..', '..', 'photos'))).filter(isPicture).sort();
    if (names.length) return { photos: names.map((name) => `/photos/${encodeURIComponent(name)}`) };
    const samples = (await readdir(path.join(here, 'samples'))).filter((name) => name.endsWith('.svg')).sort();
    return { sample: true, photos: samples.map((name) => `/widgets/photos/samples/${name}`) };
  },
};
