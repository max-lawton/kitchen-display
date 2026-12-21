// Finds the widgets and keeps the data for the visible ones fresh.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export async function openWidgets(dir, { env, cacheDir, onChange }) {
  fs.mkdirSync(cacheDir, { recursive: true, mode: 0o700 });
  const cacheFile = (name) => path.join(cacheDir, `${name}.json`);
  const loaders = new Map(); // widget name -> its server.js, or null when it has none
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory() || !fs.existsSync(path.join(dir, entry.name, 'widget.js'))) continue;
    const file = path.join(dir, entry.name, 'server.js');
    loaders.set(entry.name, fs.existsSync(file) ? (await import(pathToFileURL(file))).default : null);
  }

  const settings = []; // [widget name, its settings.js] for the phone
  for (const name of loaders.keys()) {
    const file = path.join(dir, name, 'settings.js');
    if (fs.existsSync(file)) settings.push([name, (await import(pathToFileURL(file))).default]);
  }

  const results = {}; // widget name -> { data, error, updatedAt }
  const running = new Map(); // widget name -> { key, timer }

  async function refresh(name, job) {
    let next;
    try {
      const data = await loaders.get(name).load({
        settings: job.settings,
        config: job.config,
        env,
        cacheFolder: path.join(cacheDir, name), // for files the widget wants to keep
        // For slow loads: show what is ready so far.
        publish(partial) {
          if (running.get(name) !== job) return;
          results[name] = { data: partial, error: null, updatedAt: Date.now() };
          save(name, results[name]);
          onChange();
        },
      });
      next = { data, error: null, updatedAt: Date.now() };
    } catch (err) {
      const previous = results[name];
      console.error(`${name}: ${err.message}`);
      // Keep showing the last good data when a refresh fails.
      next = { data: previous?.data ?? null, error: err.message, updatedAt: previous?.updatedAt ?? null };
    }
    if (running.get(name) !== job) return; // the settings changed while this was loading
    const previous = results[name];
    results[name] = next;
    if (!next.error) save(name, next);
    const delay = refreshDelay(job.settings);
    job.timer = setTimeout(() => refresh(name, job), next.error ? Math.min(delay, 2 * 60_000) : delay);
    if (JSON.stringify([next.data, next.error]) !== JSON.stringify([previous?.data, previous?.error])) onChange();
  }

  // Real data is also kept on disk, so a restart without internet still has something to show.
  function save(name, result) {
    try {
      if (result.data?.sample) fs.rmSync(cacheFile(name), { force: true });
      else fs.writeFileSync(cacheFile(name), JSON.stringify(result), { mode: 0o600 });
    } catch (err) {
      console.error(`${name}: couldn't save a copy (${err.message})`);
    }
  }

  function restore(name) {
    try {
      return JSON.parse(fs.readFileSync(cacheFile(name), 'utf8'));
    } catch {
      return undefined; // nothing saved yet
    }
  }

  /** Start, restart or stop refreshing so it matches the current config. */
  function sync(config) {
    if (!config) return;
    const visible = new Set(
      config.views[config.activeView].columns.flatMap((c) => c.widgets.filter((w) => !w.hidden).map((w) => w.widget)),
    );
    for (const [name, job] of running) {
      if (!visible.has(name)) {
        clearTimeout(job.timer);
        running.delete(name);
      }
    }
    for (const name of visible) {
      if (!loaders.get(name)) continue;
      const settings = config.widgets[name] ?? {};
      const key = JSON.stringify([settings, config.locale]);
      const current = running.get(name);
      if (current?.key === key) continue;
      clearTimeout(current?.timer);
      const job = { key, settings, config, timer: null };
      running.set(name, job);
      results[name] ??= restore(name);
      refresh(name, job);
    }
  }

  /** Fetch everything on screen again now. */
  function refreshAll() {
    for (const [name, old] of running) {
      clearTimeout(old.timer);
      const job = { ...old, timer: null };
      running.set(name, job);
      refresh(name, job);
    }
  }

  return { names: [...loaders.keys()], settings, results, sync, refreshAll };
}

function refreshDelay(settings) {
  const minutes = Number(settings.refreshMinutes);
  return (minutes > 0 ? Math.max(minutes, 0.5) : 15) * 60_000;
}
