import { el } from './dom.js';

const $ = (id) => document.getElementById(id);
const label = (name) => (name.charAt(0).toUpperCase() + name.slice(1)).replaceAll('-', ' ');

// The code stays in the address, so an icon added to the iPhone's home screen keeps working.
let code = new URLSearchParams(location.search).get('code') ?? '';
let state = null;
let selected = null; // the widget being moved or resized
let events = null;

// --- Talking to the display ---

async function send(action, options = {}, { seconds = 6 } = {}) {
  let answer;
  try {
    const res = await fetch('/api/remote', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Remote-Code': code },
      body: JSON.stringify({ action, ...options }),
      signal: AbortSignal.timeout(seconds * 1000),
    });
    answer = await res.json();
    if (res.status === 401) return askForCode(answer.error);
  } catch {
    return toast("Can't reach the display. Is your phone on the home Wi-Fi?");
  }
  if (answer.error) return toast(answer.error);
  return true;
}

async function connect() {
  events?.close();
  if (!code) return askForCode('');
  try {
    const res = await fetch('/api/remote/check', { headers: { 'X-Remote-Code': code }, signal: AbortSignal.timeout(6000) });
    if (res.status === 401 || res.status === 429) return askForCode((await res.json()).error);
    if (!res.ok) throw new Error();
  } catch {
    offline();
    return;
  }

  events?.close();
  events = new EventSource(`/api/remote/events?code=${encodeURIComponent(code)}`);
  events.onmessage = (event) => {
    const next = JSON.parse(event.data);
    if (state && state.startedAt !== next.startedAt) return location.reload();
    state = next;
    if (toastIsOffline) toast('');
    draw();
  };
  events.onerror = () => {
    if (events.readyState === EventSource.CLOSED) offline();
    else toast('Reconnecting…', { isOffline: true });
  };
}

let retry;
function offline() {
  toast("Can't reach the display. Trying again…", { isOffline: true });
  clearTimeout(retry);
  retry = setTimeout(connect, 4000);
}

// iPhones cut the connection while the page is in the background.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && !$('remote').hidden) connect();
});

function askForCode(message) {
  events?.close();
  $('remote').hidden = true;
  $('login').hidden = false;
  $('login-error').textContent = message;
}

$('login').addEventListener('submit', (event) => {
  event.preventDefault();
  code = $('code').value.toUpperCase().replace(/[^A-Z0-9]/g, '');
  history.replaceState(null, '', `/remote?code=${code}`);
  connect();
});

let toastTimer;
let toastIsOffline = false;
function toast(text, { isOffline = false } = {}) {
  $('toast').textContent = text;
  toastIsOffline = isOffline;
  clearTimeout(toastTimer);
  if (text && !isOffline) toastTimer = setTimeout(() => toast(''), 3500);
}

// --- Drawing ---

function draw() {
  $('login').hidden = true;
  $('remote').hidden = false;
  const { config, live, problems } = state;

  $('problems').hidden = !problems.length;
  $('problems').replaceChildren(...problems.map((problem) => el('li', '', problem)));

  $('sleep').textContent = live.asleep ? 'Wake screen' : 'Sleep screen';
  $('sleep').setAttribute('aria-pressed', live.asleep);
  $('pause-photos').textContent = live.photosPaused ? 'Play' : 'Pause';
  $('pause-photos').setAttribute('aria-pressed', live.photosPaused);

  document.querySelectorAll('main section').forEach((section) => { section.hidden = !config; });
  if (!config) return;

  document.documentElement.dataset.theme = config.theme;
  document.querySelector('meta[name="theme-color"]').content = getComputedStyle(document.body).backgroundColor;

  choices($('views'), Object.keys(config.views), config.activeView, (view) => {
    selected = null;
    send('view', { value: view });
  });
  choices($('themes'), state.themes, config.theme, (theme) => send('theme', { value: theme }));

  drawMap(config.views[config.activeView]);

  drawSettings();

  if (!draggingBrightness) showBrightness(config.brightness);
  $('text-value').textContent = `${Math.round(config.textSize * 100)}%`;
  $('text-smaller').disabled = config.textSize <= 0.7;
  $('text-bigger').disabled = config.textSize >= 1.6;
}

function choices(box, names, current, pick) {
  box.hidden = !names.length;
  box.replaceChildren(...names.map((name) => {
    const button = el('button', '', label(name));
    button.setAttribute('aria-pressed', name === current);
    button.onclick = () => pick(name);
    return button;
  }));
}

function drawMap(view) {
  const columns = view.columns
    .map((column) => ({ width: column.width ?? 1, slots: column.widgets.filter((slot) => !slot.hidden) }))
    .filter((column) => column.slots.length);
  const onScreen = columns.flatMap((column) => column.slots.map((slot) => slot.widget));
  if (!onScreen.includes(selected)) selected = null;

  const tracks = (sizes) => sizes.map((size) => `minmax(0, ${size}fr)`).join(' ');
  const map = $('map');
  map.classList.toggle('asleep', state.live.asleep);
  map.style.gridTemplateColumns = tracks(columns.map((column) => column.width));
  map.replaceChildren(...columns.map((column) => {
    const node = el('div');
    node.style.gridTemplateRows = tracks(column.slots.map((slot) => slot.size ?? 1));
    node.append(...column.slots.map(({ widget }) => {
      const button = el('button', '', label(widget));
      button.setAttribute('aria-pressed', widget === selected);
      button.onclick = () => {
        selected = widget === selected ? null : widget;
        drawMap(view);
      };
      return button;
    }));
    return node;
  }));
  if (!columns.length) map.replaceChildren(el('p', '', 'Nothing is showing. Pick a widget below.'));

  $('hint').hidden = Boolean(selected) || !columns.length;
  $('editor').hidden = !selected;
  if (selected) {
    const at = columns.findIndex((column) => column.slots.some((slot) => slot.widget === selected));
    const { slots } = columns[at];
    const row = slots.findIndex((slot) => slot.widget === selected);
    $('editor-name').textContent = label(selected);
    const allow = {
      up: row > 0,
      down: row < slots.length - 1,
      // A widget that shares its column can move past the edge, into a new column.
      left: at > 0 || (slots.length > 1 && columns.length < 4),
      right: at < columns.length - 1 || (slots.length > 1 && columns.length < 4),
      taller: slots.length > 1,
      shorter: slots.length > 1,
      wider: columns.length > 1,
      narrower: columns.length > 1,
    };
    for (const button of document.querySelectorAll('[data-move], [data-resize]')) {
      button.disabled = !allow[button.dataset.move ?? button.dataset.resize];
    }
  }

  const hidden = state.widgetNames.filter((name) => !onScreen.includes(name));
  $('hidden-widgets').hidden = !hidden.length;
  $('hidden-widgets').replaceChildren(...hidden.map((name) => {
    const button = el('button', '', `Show ${label(name).toLowerCase()}`);
    button.onclick = async () => {
      if (await send('show', { widget: name })) selected = name;
      if (state.config) drawMap(state.config.views[state.config.activeView]);
    };
    return button;
  }));

  $('photos').hidden = !onScreen.includes('photos');
}

// --- Settings: the server describes them, so new widgets need no changes here ---

const openGroups = new Set();
let drawnSettings = '';

function drawSettings({ force = false } = {}) {
  const key = JSON.stringify(state.settings);
  if (key === drawnSettings && !force) return;
  // Don't pull a field away while someone is using it. It redraws when they leave it.
  const inUse = $('settings').contains(document.activeElement) && document.activeElement.matches('input:not([type="checkbox"]), select');
  if (inUse && !force) return;
  drawnSettings = key;
  $('settings').replaceChildren(...state.settings.map(({ group, title, fields }) => {
    const details = el('details', '', el('summary', '', title), el('div', 'fields', ...fields.map((field) => drawField(group, field))));
    details.open = openGroups.has(group);
    details.ontoggle = () => (details.open ? openGroups.add(group) : openGroups.delete(group));
    return details;
  }));
}
$('settings').addEventListener('focusout', () => setTimeout(() => state?.config && drawSettings(), 50));

function drawField(group, field) {
  const { id, label: name, type, hint, value } = field;
  const inputId = `setting-${group}-${id}`;
  const title = el('label', '', name);
  title.htmlFor = inputId;
  // If the display says no, go back to showing what is really saved.
  const save = async (next) => {
    const saved = await send('setting', { group, id, value: next }, { seconds: 25 });
    if (!saved) drawSettings({ force: true });
    return saved;
  };

  if (type === 'list') return drawList(group, field, title, inputId);

  if (type === 'choice') {
    const select = el('select', '', ...field.options.map(([option, text]) => {
      const node = el('option', '', text);
      node.selected = option === value;
      return node;
    }));
    select.id = inputId;
    select.onchange = () => {
      save(field.options[select.selectedIndex][0]);
      select.blur();
    };
    return el('div', 'field', title, select);
  }

  const input = el('input');
  input.id = inputId;
  if (type === 'toggle') {
    input.type = 'checkbox';
    input.checked = value;
    input.onchange = () => save(input.checked);
    return el('div', 'field', title, input);
  }
  input.value = value;
  if (type === 'time') {
    input.type = 'time';
    input.onchange = () => input.value && save(input.value);
    return el('div', 'field', title, input);
  }

  input.autocomplete = 'off';
  input.enterKeyHint = 'done';
  const button = el('button', '', 'Save');
  const form = el('form', 'with-button', input, button);
  form.onsubmit = async (event) => {
    event.preventDefault();
    if (await busy(button, 'Saving…', () => send('setting', { group, id, value: input.value }, { seconds: 25 }))) {
      input.blur();
      toast('Saved.');
    }
  };
  return el('div', 'field wide', title, form, hint && el('small', '', hint));
}

function drawList(group, { id, items, hint }, title, inputId) {
  const row = (text, index, action) => ({ onclick: () => send(action, { group, id, index, name: text }) });
  const rows = items.map((text, index) => {
    const up = Object.assign(el('button', '', 'Up'), row(text, index, 'moveUpInList'), { disabled: index === 0 });
    const remove = Object.assign(el('button', '', 'Remove'), row(text, index, 'removeFromList'));
    up.setAttribute('aria-label', `Move ${text} up`);
    remove.setAttribute('aria-label', `Remove ${text}`);
    return el('li', '', el('span', '', text), up, remove);
  });
  const input = Object.assign(el('input'), { id: inputId, placeholder: hint, autocomplete: 'off', autocapitalize: 'none', spellcheck: false, inputMode: 'url', enterKeyHint: 'done' });
  const button = el('button', '', 'Add');
  const form = el('form', 'with-button', input, button);
  form.onsubmit = async (event) => {
    event.preventDefault();
    if (await busy(button, 'Checking…', () => send('addToList', { group, id, value: input.value }, { seconds: 45 }))) {
      input.value = '';
      input.blur();
      toast('Added.');
    }
  };
  return el('div', 'field wide', title, el('ul', 'rows', ...rows), form);
}

async function busy(button, text, work) {
  const before = button.textContent;
  button.disabled = true;
  button.textContent = text;
  try {
    return await work();
  } finally {
    button.disabled = false;
    button.textContent = before;
  }
}

// --- Buttons ---

for (const button of document.querySelectorAll('[data-move]')) {
  button.onclick = () => send('move', { widget: selected, value: button.dataset.move });
}
for (const button of document.querySelectorAll('[data-resize]')) {
  button.onclick = () => send('resize', { widget: selected, value: button.dataset.resize });
}
$('hide').onclick = () => send('hide', { widget: selected });
$('sleep').onclick = () => send('sleep', { value: !state.live.asleep });
$('previous-photo').onclick = () => send('stepPhotos', { value: -1 });
$('next-photo').onclick = () => send('stepPhotos', { value: 1 });
$('pause-photos').onclick = () => send('pausePhotos', { value: !state.live.photosPaused });
$('text-smaller').onclick = () => send('textSize', { value: state.config.textSize - 0.1 });
$('text-bigger').onclick = () => send('textSize', { value: state.config.textSize + 0.1 });
$('refresh').onclick = async () => { if (await send('refresh')) toast('Refreshing the display.'); };
$('show-code').onclick = async () => { if (await send('showCode')) toast('The QR code is on the display for a minute.'); };

// While the slider moves, send at most five updates a second, and always the last one.
let draggingBrightness = false;
let brightnessTimer = null;
let sentBrightness = null;
function showBrightness(value) {
  $('brightness').value = value;
  $('brightness-value').textContent = `${value}%`;
}
$('brightness').addEventListener('input', () => {
  draggingBrightness = true;
  $('brightness-value').textContent = `${$('brightness').value}%`;
  brightnessTimer ??= setTimeout(sendBrightness, 200);
});
$('brightness').addEventListener('change', async () => {
  clearTimeout(brightnessTimer);
  await sendBrightness();
  draggingBrightness = false;
});
async function sendBrightness() {
  brightnessTimer = null;
  const value = Number($('brightness').value);
  if (value === sentBrightness && value === state.config.brightness) return;
  sentBrightness = value;
  await send('brightness', { value });
}

connect();
