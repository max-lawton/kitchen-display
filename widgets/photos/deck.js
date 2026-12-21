// The order of the slideshow. It works like a deck of cards: every photo is shown once before any
// is repeated, and then the deck is shuffled again. The browser remembers the place, so restarting
// the display carries on instead of starting over.
const KEY = 'photo-deck';

function shuffled(list) {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function createDeck(storage) {
  let cards = [];
  let position = 0;
  let isShuffled = null; // null until the first photos arrive

  const read = (key) => { try { return JSON.parse(storage.getItem(key)); } catch { return null; } };
  const write = (key, value) => { try { storage.setItem(key, JSON.stringify(value)); } catch { /* it just won't be remembered */ } };
  // The order is long and rarely changes, so it is saved apart from the position.
  const saveOrder = () => { if (isShuffled) write(KEY, cards); };
  const savePosition = () => { if (isShuffled) write(`${KEY}-position`, position); };

  /** Use this list of photos, keeping the current place where possible. */
  function update(photos, shuffle) {
    const isFirst = isShuffled === null;
    if (isFirst && shuffle) {
      const saved = read(KEY);
      if (Array.isArray(saved)) {
        cards = saved;
        position = (Number(read(`${KEY}-position`)) || 0) + 1; // the last one was already seen
        isShuffled = true;
      }
    }

    if (!shuffle) {
      const current = cards[position];
      cards = [...photos];
      position = Math.max(0, cards.indexOf(current));
    } else if (isShuffled) {
      // Drop photos that are gone, and mix new ones into the part that is still to come.
      const available = new Set(photos);
      const known = new Set(cards);
      const added = photos.filter((photo) => !known.has(photo));
      const seen = cards.slice(0, position).filter((photo) => available.has(photo));
      const current = cards.slice(position, position + 1).filter((photo) => available.has(photo));
      const ahead = cards.slice(position + 1).filter((photo) => available.has(photo));
      cards = [...seen, ...current, ...(added.length ? shuffled([...ahead, ...added]) : ahead)];
      position = seen.length;
      if (position >= cards.length) reshuffle();
    } else {
      cards = shuffled(photos);
      position = 0;
    }
    isShuffled = shuffle;
    saveOrder();
    savePosition();
  }

  function reshuffle() {
    const last = cards.at(-1);
    cards = shuffled(cards);
    // Don't show the same photo twice in a row.
    if (cards.length > 1 && cards[0] === last) cards.push(cards.shift());
    position = 0;
    saveOrder();
  }

  function step(count) {
    position += count;
    if (position < 0) position = Math.max(0, cards.length - 1);
    else if (position >= cards.length) {
      if (isShuffled) reshuffle();
      else position = 0;
    }
    savePosition();
  }

  return { update, step, current: () => cards[position], size: () => cards.length };
}
