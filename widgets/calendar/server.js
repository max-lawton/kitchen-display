// load() returns { events } with entries like:
// { title, start, end, allDay, location, calendar, color }, with ISO dates and an exclusive end.
import { readCalendar } from './google.js';
import { sampleEvents } from './sample.js';

export default {
  async load({ settings, env }) {
    const now = new Date();
    const from = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const to = new Date(now.getFullYear(), now.getMonth(), now.getDate() + (settings.daysAhead ?? 7));

    // config.json names the calendars; the private links themselves are in .env.
    const calendars = settings.calendars ?? [{ link: 'GOOGLE_CALENDAR_1' }];
    if (!calendars.some((calendar) => env[calendar.link])) {
      return { sample: true, events: sampleEvents().filter((event) => new Date(event.start) < to) };
    }
    const missing = calendars.find((calendar) => !env[calendar.link]);
    if (missing) throw new Error(`"${missing.link}" is in config.json but has no link in .env`);

    const lists = await Promise.all(calendars.map((calendar) => readCalendar(calendar, env[calendar.link], from, to)));
    return { events: lists.flat().sort((a, b) => a.start.localeCompare(b.start)) };
  },
};
