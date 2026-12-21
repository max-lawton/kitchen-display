import { el } from '/js/dom.js';
import { createDeck } from './deck.js';

const deck = createDeck(window.localStorage); // kept between redraws so the slideshow doesn't restart
const shows = new Set(); // slideshows on screen, for the phone's buttons

export default {
  needsData: true,
  fullBleed: true,

  onLive(live, before) {
    const steps = live.photoStep - before.photoStep;
    if (steps) deck.step(steps);
    if (steps || live.photosPaused !== before.photosPaused) shows.forEach((show) => show(live.photosPaused, steps !== 0));
  },

  render(body, { data, settings, live }) {
    deck.update(data.photos, Boolean(settings.shuffle));
    const frame = el('div', 'photos');
    body.replaceChildren(frame);
    let stopped = false;
    let timer;
    let paused = live.photosPaused;
    let turn = 0; // goes up with each new picture, so a slow older one can't replace it

    const planNext = () => {
      clearTimeout(timer);
      if (paused || deck.size() < 2) return;
      timer = setTimeout(() => { deck.step(1); show(); }, Math.max(settings.secondsPerPhoto ?? 20, 3) * 1000);
    };

    async function show(tries = 0) {
      turn += 1;
      const mine = turn;
      const outdated = () => stopped || mine !== turn;
      const image = el('img');
      image.alt = '';
      image.src = deck.current();
      try {
        await image.decode();
      } catch {
        // Skip a picture that won't open, unless none of them do.
        if (outdated()) return;
        if (tries + 1 >= deck.size()) {
          body.replaceChildren(el('p', 'message', "None of the photos could be opened."));
          return;
        }
        deck.step(1);
        return show(tries + 1);
      }
      if (outdated()) return;
      const old = [...frame.children];
      frame.append(slide(image, frame));
      setTimeout(() => old.forEach((node) => node.remove()), 1300);
      planNext();
    }
    show();

    const onButton = (nowPaused, changePhoto) => {
      paused = nowPaused;
      clearTimeout(timer);
      if (changePhoto) show();
      else planNext();
    };
    shows.add(onButton);

    return () => { stopped = true; clearTimeout(timer); shows.delete(onButton); };
  },
};

// Fill the panel, unless that would crop away over a third of the photo (a portrait shot in a
// wide panel, say). Then show the whole photo over a blurred copy of itself.
function slide(image, frame) {
  const photoShape = image.naturalWidth / image.naturalHeight;
  const panelShape = frame.clientWidth / frame.clientHeight;
  const visible = Math.min(photoShape / panelShape, panelShape / photoShape);
  if (!(visible < 0.65)) return el('div', 'photo', image);
  const backdrop = image.cloneNode();
  backdrop.className = 'photo-backdrop';
  image.className = 'photo-whole';
  return el('div', 'photo', backdrop, image);
}
