// Lays out the active view and draws each widget. The server pushes every change here.
import { el } from './dom.js';
import { remoteCard } from '/widgets/remote/widget.js';

const screen = document.getElementById('screen');
const notice = document.getElementById('notice');
const codeBox = document.getElementById('code');
const dim = document.getElementById('dim');
const modules = new Map(); // widget name -> its widget.js, loaded once

let state = null;
let layoutKey = null;
let panels = [];

function apply(next) {
  if (state && (state.startedAt !== next.startedAt || state.live.reloads !== next.live.reloads)) return location.reload();
  const before = state;
  state = next;
  showNotice();
  dim.style.opacity = state.live.asleep ? 1 : 1 - Math.min(100, Math.max(20, state.config?.brightness ?? 100)) / 100;

  const { config } = state;
  if (!config) {
    layoutKey = null;
    panels.forEach(stop);
    panels = [];
    document.documentElement.dataset.theme = 'day';
    showMessage('Fix config.json to start the display.');
    return;
  }

  document.documentElement.dataset.theme = config.theme ?? 'day';
  document.documentElement.style.setProperty('--text-size', config.textSize ?? 1);

  const key = JSON.stringify([config.views[config.activeView], config.textSize]);
  if (key !== layoutKey) {
    layoutKey = key;
    buildLayout(config.views[config.activeView]);
  }
  panels.forEach((panel) => draw(panel));

  // Pass on phone buttons, such as "next photo", without redrawing the widget.
  if (before && JSON.stringify(before.live) !== JSON.stringify(state.live)) {
    new Set(panels.map((panel) => panel.widget)).forEach((widget) => widget?.onLive?.(state.live, before.live));
  }

  if (before ? before.live.codeShown !== state.live.codeShown : !isShowing('remote')) showCode();
}

const isShowing = (name) => panels.some((panel) => panel.name === name);

// The QR code also appears for a minute at startup if no widget shows it, so restarting the
// display always lets a phone back in.
let codeTimer;
function showCode() {
  codeBox.replaceChildren(remoteCard(state.remote));
  codeBox.hidden = false;
  clearTimeout(codeTimer);
  codeTimer = setTimeout(() => { codeBox.hidden = true; }, 60_000);
}

function buildLayout(view) {
  panels.forEach(stop);
  panels = [];
  const columns = view.columns
    .map((column) => ({ ...column, widgets: column.widgets.filter((slot) => !slot.hidden) }))
    .filter((column) => column.widgets.length);

  if (!columns.length) {
    showMessage('Every widget in this view is hidden.');
    return;
  }

  const tracks = (sizes) => sizes.map((size) => `minmax(0, ${size ?? 1}fr)`).join(' ');
  screen.style.gridTemplateColumns = tracks(columns.map((column) => column.width));
  screen.replaceChildren(...columns.map((column) => {
    const node = el('div', 'column');
    node.style.gridTemplateRows = tracks(column.widgets.map((slot) => slot.size));
    for (const slot of column.widgets) {
      const body = el('div', 'panel-body');
      const panel = { name: slot.widget, body, node: el('section', 'panel', body), drawnKey: null, cleanup: null };
      panels.push(panel);
      node.append(panel.node);
    }
    return node;
  }));
}

function showMessage(text) {
  screen.style.gridTemplateColumns = '';
  screen.replaceChildren(el('p', 'screen-message', text));
}

async function draw(panel, { force = false } = {}) {
  const { config, results, widgetNames, remote, live } = state;
  const { name, body, node } = panel;
  if (!widgetNames.includes(name)) {
    body.replaceChildren(el('p', 'message', `There is no widget called "${name}". Available: ${widgetNames.join(', ')}.`));
    return;
  }

  const result = results[name] ?? null;
  const settings = config.widgets[name] ?? {};
  const key = JSON.stringify([result?.data, result?.error, settings, config.locale, config.hour12, name === 'remote' && remote]);
  if (key === panel.drawnKey && !force) return;
  panel.drawnKey = key;

  try {
    const widget = await loadModule(name);
    if (!panels.includes(panel) || panel.drawnKey !== key) return; // something newer took over
    stop(panel);
    node.classList.toggle('full-bleed', Boolean(widget.fullBleed));
    node.classList.toggle('feature', Boolean(widget.feature));
    node.querySelector('.tag')?.remove();
    panel.widget = widget;

    if (widget.needsData && !result?.data) {
      body.replaceChildren(el('p', 'message', result?.error ? `${name} couldn't load: ${result.error}` : 'Loading…'));
      return;
    }
    panel.cleanup = widget.render(body, {
      data: result?.data,
      settings,
      locale: config.locale || undefined,
      hour12: config.hour12 ?? true,
      remote,
      live,
    }) ?? null;
    if (result?.error) {
      const since = new Intl.DateTimeFormat(config.locale || undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit', hour12: config.hour12 ?? true });
      node.append(el('span', 'tag', `Not updated since ${since.format(result.updatedAt)}`));
    } else if (result?.data?.sample) {
      node.append(el('span', 'tag', 'Sample data'));
    }
  } catch (err) {
    console.error(err);
    body.replaceChildren(el('p', 'message', `The ${name} widget has an error: ${err.message}`));
  }
}

function stop(panel) {
  panel.cleanup?.();
  panel.cleanup = null;
}

function loadModule(name) {
  if (!modules.has(name)) {
    const css = el('link');
    css.rel = 'stylesheet';
    css.href = `/widgets/${name}/widget.css`;
    const cssReady = new Promise((done) => { css.onload = css.onerror = done; });
    document.head.append(css);
    modules.set(name, Promise.all([import(`/widgets/${name}/widget.js`), cssReady, document.fonts.ready]).then(([m]) => m.default));
  }
  return modules.get(name);
}

// Clocks and "now" markers redraw at the start of each minute.
function everyMinute() {
  setTimeout(() => {
    panels.filter((panel) => panel.widget?.everyMinute).forEach((panel) => draw(panel, { force: true }));
    everyMinute();
  }, 60_000 - (Date.now() % 60_000) + 20);
}
everyMinute();

let resizeTimer;
addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => state && panels.forEach((panel) => draw(panel, { force: true })), 150);
});

// --- Connection to the server ---

let offline = false;
let offlineTimer = null;

function showNotice() {
  const problem = state?.configError;
  const text = offline
    ? 'Lost the connection to the server. Trying again…'
    : problem && (state.config ? `${problem} Showing the last working settings.` : problem);
  notice.hidden = !text;
  notice.textContent = text || '';
}

function connect() {
  const events = new EventSource('/api/events');
  events.onmessage = (event) => {
    clearTimeout(offlineTimer);
    offlineTimer = null;
    offline = false;
    apply(JSON.parse(event.data));
  };
  events.onerror = () => {
    offlineTimer ??= setTimeout(() => { offline = true; showNotice(); }, 8000);
    if (events.readyState === EventSource.CLOSED) setTimeout(connect, 3000);
  };
}
connect();
