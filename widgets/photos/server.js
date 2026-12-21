// Pictures come from the Google Photos album in .env. Without one, they come from the photos
// folder, and if that is empty too, from the sample pictures.
import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { syncAlbum } from './google.js';

const here = import.meta.dirname;
const isPicture = (name) => /\.(jpe?g|png|webp|gif|avif)$/i.test(name) && !name.startsWith('.');

export default {
  async load({ settings, env, cacheFolder }) {
    if (env.GOOGLE_PHOTOS_ALBUM) {
      const names = await syncAlbum(env.GOOGLE_PHOTOS_ALBUM, cacheFolder, settings.maxPhotos ?? 100);
      return { photos: names.map((name) => `/cache/photos/${name}`) };
    }
    const names = (await readdir(path.join(here, '..', '..', 'photos'))).filter(isPicture).sort();
    if (names.length) return { photos: names.map((name) => `/photos/${encodeURIComponent(name)}`) };
    const samples = (await readdir(path.join(here, 'samples'))).filter((name) => name.endsWith('.svg')).sort();
    return { sample: true, photos: samples.map((name) => `/widgets/photos/samples/${name}`) };
  },
};
