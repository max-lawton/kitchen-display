import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { onlyThisComputer, openAccess } from './access.js';
import { findRemote } from './address.js';
import { openConfig, themeNames } from './config.js';
import { RemoteError, createActions, newLive } from './remote.js';
import { openScreen } from './screen.js';
import { createSettings } from './settings.js';
import { openWidgets } from './widgets.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const at = (...parts) => path.join(root, ...parts);

try {
  process.loadEnvFile(at('.env'));
} catch (err) {
  if (err.code !== 'ENOENT') throw err; // having no .env yet is fine
}

const startedAt = Date.now();
const live = newLive();
const access = openAccess(at('.remote-code'));

const configStore = openConfig(at('config.json'), () => {
  widgets.sync(configStore.config);
  broadcast();
});
const port = configStore.config?.port ?? 3000;
const widgets = await openWidgets(at('widgets'), {
  env: process.env,
  cacheDir: at('cache'),
  onChange: broadcast,
});
const settings = createSettings({ configStore, widgetSettings: widgets.settings });
let remote = await findRemote(port, access.code, { checkName: false });
widgets.sync(configStore.config);

// The network can appear after startup, or hand out a new address later.
async function updateRemote() {
  const next = await findRemote(port, access.code, { checkName: true }).catch(() => null);
  if (JSON.stringify(next) === JSON.stringify(remote)) return;
  remote = next;
  broadcast();
}
updateRemote();
setInterval(updateRemote, 30_000);

// --- Live updates: each open page gets its full state whenever something changes ---

const displays = new Set();
const phones = new Set();

const displayState = () => ({
  startedAt, // a new value tells open pages to reload themselves
  config: configStore.config,
  configError: configStore.error,
  widgetNames: widgets.names,
  results: widgets.results,
  live,
  remote,
});

// Phones get the settings, but no calendar entries or photos.
const phoneState = () => ({
  startedAt,
  config: configStore.config && {
    theme: configStore.config.theme ?? 'day',
    brightness: configStore.config.brightness ?? 100,
    textSize: configStore.config.textSize ?? 1,
    activeView: configStore.config.activeView,
    views: configStore.config.views,
  },
  settings: configStore.config ? settings.describe() : [],
  themes: themeNames(),
  widgetNames: widgets.names,
  live,
  problems: [
    configStore.error,
    ...Object.entries(widgets.results).map(([name, result]) => {
      const problem = result?.error ?? result?.data?.problem; // a problem means only part of it failed
      return problem && `${name}: ${problem}.`;
    }),
  ].filter(Boolean),
});

function broadcast() {
  for (const [pages, state] of [[displays, displayState], [phones, phoneState]]) {
    if (!pages.size) continue;
    const message = `data: ${JSON.stringify(state())}\n\n`;
    for (const res of pages) res.write(message);
  }
}

const screen = openScreen({ live, getConfig: () => configStore.config, onChange: broadcast });

const liveUpdates = (pages, state) => (req, res) => {
  res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' });
  res.write(`retry: 3000\ndata: ${JSON.stringify(state())}\n\n`);
  pages.add(res);
  const keepAlive = setInterval(() => res.write(': still here\n\n'), 25_000);
  req.on('close', () => {
    clearInterval(keepAlive);
    pages.delete(res);
  });
};

// --- Pages ---

const app = express();
app.disable('x-powered-by');
app.use((_req, res, next) => {
  res.set({ 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY' });
  next();
});

// Only on this computer: the display, and the private data it shows.
app.get('/display', onlyThisComputer, (_req, res) => res.sendFile(at('public', 'display.html')));
app.get('/api/events', onlyThisComputer, liveUpdates(displays, displayState));
// Lets scripts/kiosk.sh notice when the page has crashed.
app.get('/api/displays', onlyThisComputer, (_req, res) => res.json({ open: displays.size }));
app.use('/photos', onlyThisComputer, express.static(at('photos')));
app.use('/cache/photos', onlyThisComputer, express.static(at('cache', 'photos')));

// For phones: the page itself is open, but it can't do anything without the access code.
app.get('/', (_req, res) => res.redirect('/remote'));
app.get('/remote', (_req, res) => res.sendFile(at('public', 'remote.html')));
app.get('/api/remote/check', access.requireCode, (_req, res) => res.json({ ok: true }));
app.get('/api/remote/events', access.requireCode, liveUpdates(phones, phoneState));

const actions = createActions({ configStore, widgets, live, settings });
app.post('/api/remote', access.requireCode, express.json({ limit: '10kb' }), async (req, res) => {
  const { action, ...options } = req.body ?? {};
  if (!Object.hasOwn(actions, action)) return res.status(400).json({ error: "The display doesn't know that button." });
  try {
    await actions[action](options);
  } catch (err) {
    if (err instanceof RemoteError) return res.status(409).json({ error: err.message });
    console.error(err);
    return res.status(500).json({ error: "The display couldn't save that change." });
  }
  broadcast();
  screen.update();
  return res.json({ ok: true });
});

// Each widget's server-side code stays private; the rest of its folder is for the display.
app.use('/widgets', (req, res, next) => (/\/(server|settings|google|sample)\.js$/i.test(decodeURIComponent(req.path)) ? res.sendStatus(404) : next()));
app.use('/widgets', express.static(at('widgets')));
app.use('/fonts', express.static(at('node_modules', '@fontsource-variable'), { maxAge: '30d' }));
app.use(express.static(at('public'), { index: false, extensions: false }));

app.use((err, _req, res, _next) => {
  const status = err.status >= 400 && err.status < 500 ? err.status : 500;
  if (status === 500) console.error(err);
  res.status(status).json({ error: "The display couldn't read that request." });
});

app.listen(port, (err) => {
  if (err) {
    console.error(err.code === 'EADDRINUSE' ? `Port ${port} is already in use. Change "port" in config.json.` : err.message);
    process.exit(1);
  }
  console.log(`Kitchen display: http://localhost:${port}/display`);
  console.log(remote ? 'Phone remote: scan the QR code on the display' : 'Phone remote: waiting for a network connection');
});
