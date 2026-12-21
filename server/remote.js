// Everything the phone remote can do. Lasting changes are saved to config.json. The rest (sleep,
// pausing photos) lives in "live" and goes back to normal when the server restarts.
import { RemoteError, hide, move, resize, show } from './layout.js';
import { themeNames } from './config.js';

export { RemoteError };

export const newLive = () => ({ asleep: false, photosPaused: false, photoStep: 0, reloads: 0, codeShown: 0 });

const between = (value, low, high) => {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new RemoteError('That needs a number.');
  return Math.min(high, Math.max(low, value));
};

export function createActions({ configStore, widgets, live, settings }) {
  const change = (edit) => configStore.update(edit);
  const changeView = (edit) => change((config) => edit(config.views[config.activeView]));

  return {
    ...settings.actions,

    view: ({ value }) => change((config) => {
      if (!Object.hasOwn(config.views, value)) throw new RemoteError('That view no longer exists.');
      config.activeView = value;
    }),
    theme: ({ value }) => change((config) => {
      if (!themeNames().includes(value)) throw new RemoteError('That theme no longer exists.');
      config.theme = value;
    }),
    brightness: ({ value }) => change((config) => { config.brightness = Math.round(between(value, 20, 100)); }),
    textSize: ({ value }) => change((config) => { config.textSize = Math.round(between(value, 0.7, 1.6) * 10) / 10; }),

    resize: ({ widget, value }) => changeView((view) => resize(view, widget, value)),
    move: ({ widget, value }) => changeView((view) => move(view, widget, value)),
    hide: ({ widget }) => changeView((view) => hide(view, widget)),
    show: ({ widget }) => changeView((view) => {
      if (!widgets.names.includes(widget)) throw new RemoteError('That widget no longer exists.');
      show(view, widget);
    }),

    sleep: ({ value }) => { live.asleep = value === true; },
    pausePhotos: ({ value }) => { live.photosPaused = value === true; },
    stepPhotos: ({ value }) => { live.photoStep += value === -1 ? -1 : 1; },
    showCode: () => {
      live.asleep = false; // or nobody could see it
      live.codeShown += 1;
    },
    refresh: () => {
      widgets.refreshAll();
      live.reloads += 1;
    },
  };
}
