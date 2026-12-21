// Layout changes made from the phone. Sizes only matter compared with their neighbors, so a resize
// divides the space into 20 steps and moves one step between neighbors.
const STEPS = 20;
const SMALLEST = 3;
const MAX_COLUMNS = 4;

/** A problem worth showing on the phone, as opposed to a bug. */
export class RemoteError extends Error {}

const shown = (column) => column.widgets.filter((slot) => !slot.hidden);

function find(view, widget) {
  for (const column of view.columns) {
    const slot = column.widgets.find((s) => s.widget === widget && !s.hidden);
    if (slot) return { column, slot };
  }
  throw new RemoteError('That widget is no longer on the screen.');
}

function toSteps(sizes) {
  const total = sizes.reduce((sum, size) => sum + size, 0);
  const exact = sizes.map((size) => (size / total) * STEPS);
  const steps = exact.map((size) => Math.max(1, Math.floor(size)));
  const byRemainder = exact.map((size, i) => i).sort((a, b) => (exact[b] % 1) - (exact[a] % 1));
  for (let i = 0; steps.reduce((sum, size) => sum + size, 0) < STEPS; i += 1) steps[byRemainder[i % steps.length]] += 1;
  return steps;
}

function resizeAmong(items, target, key, change) {
  if (items.length < 2) throw new RemoteError('It already fills all the space there.');
  const steps = toSteps(items.map((item) => item[key] ?? 1));
  const at = items.indexOf(target);
  let other = at + 1 < items.length ? at + 1 : at - 1;
  if (change > 0 && steps[other] <= SMALLEST) {
    other = steps.reduce((best, size, i) => (i !== at && (best === at || size > steps[best]) ? i : best), at);
  }
  if (steps[change > 0 ? other : at] <= SMALLEST) {
    throw new RemoteError(change > 0 ? 'There is no more room to give it.' : "That's as small as it goes.");
  }
  steps[at] += change;
  steps[other] -= change;
  items.forEach((item, i) => { item[key] = steps[i]; });
}

export function resize(view, widget, direction) {
  const { column, slot } = find(view, widget);
  const changes = { taller: ['size', 1], shorter: ['size', -1], wider: ['width', 1], narrower: ['width', -1] };
  if (!Object.hasOwn(changes, direction)) throw new RemoteError('Unknown resize.');
  const [key, change] = changes[direction];
  if (key === 'size') resizeAmong(shown(column), slot, key, change);
  else resizeAmong(view.columns.filter((c) => shown(c).length), column, key, change);
}

export function move(view, widget, direction) {
  const { column, slot } = find(view, widget);
  if (direction === 'up' || direction === 'down') {
    const neighbors = shown(column);
    const other = neighbors[neighbors.indexOf(slot) + (direction === 'up' ? -1 : 1)];
    if (!other) throw new RemoteError(`It's already at the ${direction === 'up' ? 'top' : 'bottom'}.`);
    const a = column.widgets.indexOf(slot);
    const b = column.widgets.indexOf(other);
    [column.widgets[a], column.widgets[b]] = [other, slot];
    return;
  }
  if (direction !== 'left' && direction !== 'right') throw new RemoteError('Unknown move.');

  const step = direction === 'left' ? -1 : 1;
  const columns = view.columns.filter((c) => shown(c).length);
  let target = columns[columns.indexOf(column) + step];
  if (!target) {
    // Past the edge: start a new column, if that would change anything.
    if (shown(column).length < 2) throw new RemoteError(`It's already at the ${direction} edge.`);
    if (columns.length >= MAX_COLUMNS) throw new RemoteError(`A view can have up to ${MAX_COLUMNS} columns.`);
    target = { width: Math.min(...columns.map((c) => c.width ?? 1)), widgets: [] };
    view.columns.splice(view.columns.indexOf(column) + (step > 0 ? 1 : 0), 0, target);
  }
  const row = shown(column).indexOf(slot);
  const before = shown(target)[row];
  // Match the new neighbors' scale, so the widget doesn't arrive huge or tiny.
  const sizes = shown(target).map((s) => s.size ?? 1);
  slot.size = sizes.length ? Math.round((sizes.reduce((a, b) => a + b, 0) / sizes.length) * 10) / 10 : 1;
  column.widgets.splice(column.widgets.indexOf(slot), 1);
  target.widgets.splice(before ? target.widgets.indexOf(before) : target.widgets.length, 0, slot);
  view.columns = view.columns.filter((c) => c.widgets.length);
}

export function hide(view, widget) {
  find(view, widget).slot.hidden = true;
}

/** Shows a hidden widget where it was, or adds one the view doesn't have yet. */
export function show(view, widget) {
  for (const column of view.columns) {
    const slot = column.widgets.find((s) => s.widget === widget);
    if (slot?.hidden) {
      delete slot.hidden;
      return;
    }
    if (slot) return;
  }
  const last = view.columns.at(-1);
  if (!last) {
    view.columns.push({ width: 1, widgets: [{ widget, size: 1 }] });
    return;
  }
  const sizes = shown(last).map((s) => s.size ?? 1);
  const size = sizes.length ? Math.round((sizes.reduce((a, b) => a + b, 0) / sizes.length) * 10) / 10 : 1;
  last.widgets.push({ widget, size });
}
