// Turns the Pi's screen off and on: from the phone's sleep button, and overnight as set by
// "screenOff" in config.json. Elsewhere the sleep button just makes the page black.
import { execFile } from 'node:child_process';
import { readdirSync } from 'node:fs';

const isKiosk = process.env.KITCHEN_KIOSK === '1'; // set by install.sh

const minutes = (time) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));

/** Is this time of day inside the hours? They may run past midnight. */
export function isWithin(hours, now) {
  if (!hours) return false;
  const [from, to, at] = [minutes(hours.from), minutes(hours.to), now.getHours() * 60 + now.getMinutes()];
  return from <= to ? at >= from && at < to : at >= from || at < to;
}

export function openScreen({ live, getConfig, onChange }) {
  if (!isKiosk) return { update() {} };

  let isOff = null; // unknown at first: the screen may still be off from before a restart
  let timer;

  function switchPower() {
    const off = live.asleep;
    if (off === isOff) return;
    // The desktop's own connection, which exists once it has started.
    const folder = process.env.XDG_RUNTIME_DIR ?? `/run/user/${process.getuid()}`;
    let display;
    try {
      display = readdirSync(folder).find((name) => /^wayland-\d+$/.test(name));
    } catch { /* the desktop hasn't started yet */ }
    if (!display) return;
    const env = { ...process.env, XDG_RUNTIME_DIR: folder, WAYLAND_DISPLAY: display };
    execFile('wlopm', [off ? '--off' : '--on', '*'], { env, timeout: 10_000 }, (err) => {
      if (err) console.error(`screen: couldn't turn it ${off ? 'off' : 'on'} (${err.message.trim()})`);
      else isOff = off;
      if (!err && live.asleep !== off) switchPower(); // the button was pressed again meanwhile
    });
  }

  /** Call after "asleep" changes. Off waits for the page to fade to black; on is immediate. */
  function update() {
    clearTimeout(timer);
    timer = setTimeout(switchPower, live.asleep ? 1000 : 0);
  }

  // Only act when the hours begin or end, so waking the screen at night from a phone works.
  // Starting two minutes late means a restart at night always shows the QR code for a while.
  let wasNight = false;
  const startedAt = Date.now();
  const startDelay = Number(process.env.KITCHEN_SCREEN_DELAY ?? 120) * 1000;
  function checkHours() {
    if (Date.now() - startedAt < startDelay) return;
    const isNight = isWithin(getConfig()?.screenOff, new Date());
    if (isNight !== wasNight) {
      wasNight = isNight;
      if (live.asleep !== isNight) {
        live.asleep = isNight;
        onChange();
      }
    }
  }
  update();
  setInterval(() => {
    checkHours();
    update(); // also retries if the desktop wasn't ready or switching failed
  }, Number(process.env.KITCHEN_SCREEN_CHECK ?? 15) * 1000);

  return { update };
}
