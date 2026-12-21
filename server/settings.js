// The settings that can be changed from the phone. Each widget lists its own in widgets/<name>/settings.js,
// and the ones for the whole display are below. Everything is saved to config.json.
//
// A settings file exports { title, fields(settings) }, where fields returns a list of:
//   { id, label, type: 'choice', options: [[value, label], ...] }
//   { id, label, type: 'toggle' }
//   { id, label, type: 'time' }
//   { id, label, type: 'text', hint, optional, check(text) }   check may be async, and returns the text to save
//   { id, label, type: 'list', name(item), hint, create(text, items) }   create may be async, and returns the new item
// An id such as "calendars.0.name" reaches inside a list. A field can have its own value and save(settings, value).
import { RemoteError } from './layout.js';

const isTime = (value) => typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);

const display = {
  title: 'Clock and screen',
  fields: (config) => [
    { id: 'hour12', label: 'Clock', type: 'choice', value: config.hour12 ?? true, options: [[true, '12-hour'], [false, '24-hour']] },
    {
      id: 'screenOff',
      label: 'Turn the screen off at night',
      type: 'toggle',
      value: Boolean(config.screenOff),
      save(target, isOn) {
        if (isOn) target.screenOff ??= { from: '23:00', to: '06:00' };
        else delete target.screenOff;
      },
    },
    ...(config.screenOff ? [
      { id: 'screenOff.from', label: 'Off at', type: 'time' },
      { id: 'screenOff.to', label: 'Back on at', type: 'time' },
    ] : []),
  ],
};

const read = (target, id) => id.split('.').reduce((value, part) => value?.[part], target);
function write(target, id, value) {
  const parts = id.split('.');
  const last = parts.pop();
  const parent = parts.reduce((object, part) => object[part], target);
  parent[last] = value;
}

async function checked(run) {
  try {
    return await run();
  } catch (err) {
    throw new RemoteError(`${err.message.charAt(0).toUpperCase()}${err.message.slice(1)}.`.replace(/\.\.$/, '.'));
  }
}

/** Turns what the phone sent into the value to save, or explains what is wrong with it. */
async function accept(field, value) {
  if (field.type === 'toggle' && typeof value === 'boolean') return value;
  if (field.type === 'choice' && field.options.some(([option]) => option === value)) return value;
  if (field.type === 'time' && isTime(value)) return value;
  if (field.type === 'text' && typeof value === 'string') {
    const text = value.trim().slice(0, 100);
    if (!text && !field.optional) throw new RemoteError(`${field.label} can't be empty.`);
    return field.check ? checked(() => field.check(text)) : text;
  }
  throw new RemoteError("That value doesn't work here.");
}

export function createSettings({ configStore, widgetSettings }) {
  const groups = new Map([['display', display], ...widgetSettings]);
  // The part of config.json a group's settings live in.
  const targetOf = (config, group) => (group === 'display' ? config : (config.widgets[group] ??= {}));

  function find(group, id, config = configStore.config) {
    const target = groups.has(group) && config ? targetOf(structuredClone(config), group) : null;
    const field = target && groups.get(group).fields(target).find((f) => f.id === id);
    if (!field) throw new RemoteError('That setting no longer exists.');
    return { field, target };
  }

  /** What the phone needs to draw the settings. */
  function describe() {
    const config = structuredClone(configStore.config);
    return [...groups].map(([group, { title, fields }]) => {
      const target = targetOf(config, group);
      return {
        group,
        title,
        fields: fields(target).map((field) => {
          const { id, label, type, hint } = field;
          const value = field.value ?? read(target, id);
          if (type === 'list') return { id, label, type, hint, items: (value ?? []).map(field.name) };
          if (type !== 'choice') return { id, label, type, hint, value: value ?? (type === 'toggle' ? false : '') };
          // Keep showing a value that was typed into config.json by hand.
          const isListed = field.options.some(([option]) => option === value);
          const extra = value === undefined ? [null, 'Choose…'] : [value, String(value)];
          return { id, label, type, hint, value: value ?? null, options: isListed ? field.options : [extra, ...field.options] };
        }),
      };
    });
  }

  const editList = (group, id, edit) => configStore.update((config) => {
    const { field } = find(group, id, config);
    if (field.type !== 'list') throw new RemoteError('That setting is not a list.');
    const target = targetOf(config, group);
    const items = read(target, id) ?? [];
    edit(items, field);
    write(target, id, items);
  });
  // Another phone may have changed the list meanwhile, so check that the row is still the same one.
  const rowOf = (items, field, { index, name }) => {
    if (!Number.isInteger(index) || !items[index] || field.name(items[index]) !== name) {
      throw new RemoteError('The list has changed. Try again.');
    }
    return index;
  };

  const actions = {
    async setting({ group, id, value }) {
      const { field } = find(group, id);
      const accepted = await accept(field, value);
      configStore.update((config) => {
        find(group, id, config);
        const target = targetOf(config, group);
        if (field.save) field.save(target, accepted);
        else write(target, id, accepted);
        if (config.screenOff && config.screenOff.from === config.screenOff.to) {
          throw new RemoteError('The two times need to be different.');
        }
      });
    },
    async addToList({ group, id, value }) {
      const { field, target } = find(group, id);
      if (field.type !== 'list' || typeof value !== 'string' || !value.trim()) throw new RemoteError('Type something to add first.');
      const item = await checked(() => field.create(value.trim().slice(0, 500), read(target, id) ?? []));
      editList(group, id, (items) => items.push(item));
    },
    removeFromList: ({ group, id, ...row }) => editList(group, id, (items, field) => items.splice(rowOf(items, field, row), 1)),
    moveUpInList: ({ group, id, ...row }) => editList(group, id, (items, field) => {
      const index = rowOf(items, field, row);
      if (index > 0) items.splice(index - 1, 0, ...items.splice(index, 1));
    }),
  };
  return { describe, actions };
}
