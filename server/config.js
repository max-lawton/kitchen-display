// Reads config.json, checks it, watches it for changes, and saves changes made from the phone.
// If an edit breaks the file, the last working settings stay in use.
import fs from 'node:fs';
import path from 'node:path';
import { RemoteError } from './layout.js';

const themesFile = path.join(import.meta.dirname, '..', 'public', 'themes.css');

/** The themes are whatever public/themes.css defines. */
export const themeNames = () =>
  [...fs.readFileSync(themesFile, 'utf8').matchAll(/^\[data-theme="([\w-]+)"\]/gm)].map((match) => match[1]);

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** Returns a sentence describing the first problem found, or null. */
export function findProblem(config) {
  if (!isObject(config)) return 'the file must contain one { } object';
  if (!isObject(config.views) || !Object.keys(config.views).length) return '"views" must list at least one view';
  if (!isObject(config.widgets)) return '"widgets" must be an object of widget settings';
  if (!Object.hasOwn(config.views, config.activeView)) {
    return `"activeView" is "${config.activeView}", but the views are: ${Object.keys(config.views).join(', ')}`;
  }
  if (config.theme !== undefined && !themeNames().includes(config.theme)) {
    return `"theme" is "${config.theme}", but the themes are: ${themeNames().join(', ')}`;
  }
  for (const key of ['textSize', 'brightness']) {
    if (!isSize(config[key])) return `"${key}" must be a number above 0`;
  }
  if (config.screenOff !== undefined) {
    const isTime = (time) => typeof time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(time);
    if (!isTime(config.screenOff?.from) || !isTime(config.screenOff?.to)) {
      return '"screenOff" needs "from" and "to" times like "23:00" and "06:00"';
    }
  }
  for (const [name, view] of Object.entries(config.views)) {
    if (!Array.isArray(view?.columns)) return `the "${name}" view needs a "columns" list`;
    for (const column of view.columns) {
      if (!Array.isArray(column?.widgets)) return `every column in the "${name}" view needs a "widgets" list`;
      if (!isSize(column.width)) return `a column "width" in the "${name}" view must be a number above 0`;
      for (const slot of column.widgets) {
        if (typeof slot?.widget !== 'string') return `every entry in the "${name}" view needs a "widget" name`;
        if (!isSize(slot.size)) return `the "size" of "${slot.widget}" in the "${name}" view must be a number above 0`;
      }
    }
  }
  return null;
}

// Sizes may be left out; they then count as 1.
const isSize = (v) => v === undefined || (typeof v === 'number' && v > 0);

function parse(text) {
  let config;
  try {
    config = JSON.parse(text);
  } catch (err) {
    const position = /position (\d+)/.exec(err.message);
    const where = position ? ` near line ${text.slice(0, Number(position[1])).split('\n').length}` : '';
    throw new Error(`there is a typing mistake${where} (often a missing or extra comma)`);
  }
  const problem = findProblem(config);
  if (problem) throw new Error(problem);
  return config;
}

/** Writes JSON the way config.json is laid out by hand: small groups stay on one line. */
export function format(value, indent = '') {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  const isList = Array.isArray(value);
  const [open, close] = isList ? '[]' : '{}';
  const entries = isList ? value.map((v) => ['', v]) : Object.entries(value).map(([k, v]) => [`${JSON.stringify(k)}: `, v]);
  if (!entries.length) return open + close;
  if (entries.every(([, v]) => v === null || typeof v !== 'object')) {
    const line = `${open} ${entries.map(([k, v]) => k + JSON.stringify(v)).join(', ')} ${close}`;
    if (line.length <= 100) return line;
  }
  const inner = `${indent}  `;
  return `${open}\n${entries.map(([k, v]) => inner + k + format(v, inner)).join(',\n')}\n${indent}${close}`;
}

export function openConfig(file, onChange) {
  const store = { config: null, error: null };
  let lastText = null;

  function read() {
    let text;
    try {
      text = fs.readFileSync(file, 'utf8');
    } catch (err) {
      text = null;
      store.error = `config.json can't be read (${err.code}).`;
    }
    if (text === lastText && text !== null) return false;
    lastText = text;
    if (text !== null) {
      try {
        store.config = parse(text);
        store.error = null;
      } catch (err) {
        store.error = `config.json: ${err.message}.`;
      }
    }
    if (store.error) console.error(store.error);
    return true;
  }

  read();

  /** Change the settings and save them. Works on the file's latest contents, so hand edits survive. */
  store.update = (edit) => {
    const editedByHand = read();
    if (store.error) {
      if (editedByHand) onChange();
      throw new RemoteError(`Can't save until this is fixed: ${store.error}`);
    }
    const next = structuredClone(store.config);
    edit(next);
    const problem = findProblem(next);
    if (problem) throw new Error(problem);
    const text = `${format(next)}\n`;
    if (JSON.stringify(next) !== JSON.stringify(store.config)) {
      // Write a full copy first, so a power cut can't leave half a file.
      fs.writeFileSync(`${file}.new`, text);
      fs.renameSync(`${file}.new`, file);
      lastText = text;
      store.config = next;
    } else if (!editedByHand) return;
    onChange();
  };

  // Watch the folder, because many editors replace the file instead of writing to it.
  let timer;
  fs.watch(path.dirname(file), (_event, name) => {
    if (name && name !== path.basename(file)) return;
    clearTimeout(timer);
    timer = setTimeout(() => read() && onChange(), 150);
  });

  return store;
}
