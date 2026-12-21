// Reads Google Calendar through each calendar's "Secret address in iCal format". The name of an
// .ics file in the project folder also works, but a file only changes when you replace it.
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import ical from 'node-ical';
import { download } from '../../server/fetch.js';

const text = (value) => String(value?.val ?? value ?? '').trim();

async function open(link, what) {
  if (/^(https?|webcal):/i.test(link)) {
    return (await download(link.replace(/^webcal:/i, 'https:'), { what })).text();
  }
  try {
    if (!/\.ics$/i.test(link)) throw new Error();
    return await readFile(path.resolve(import.meta.dirname, '..', '..', link), 'utf8');
  } catch {
    throw new Error(`${what} in .env is neither a link nor an .ics file in the project folder`);
  }
}

export async function readCalendar(calendar, link, from, to) {
  const what = calendar.name ? `The "${calendar.name}" calendar link` : 'The calendar link';
  const file = await open(link, what);
  if (!file.trimStart().startsWith('BEGIN:VCALENDAR')) {
    throw new Error(`${what} is the wrong kind. Use the "Secret address in iCal format", which ends in .ics`);
  }

  const events = [];
  for (const item of Object.values(await ical.async.parseICS(file))) {
    if (item?.type !== 'VEVENT' || !item.start) continue;
    let instances;
    try {
      instances = ical.expandRecurringEvent(item, { from, to, expandOngoing: true });
    } catch (err) {
      console.error(`calendar: skipped an event that couldn't be read (${err.message})`);
      continue;
    }
    for (const { start, end, summary, isFullDay, event } of instances) {
      if (event.status === 'CANCELLED' || start >= to || (end <= from && start < from)) continue;
      events.push({
        title: text(summary) || 'Busy',
        start: start.toISOString(),
        end: end.toISOString(),
        allDay: isFullDay,
        location: text(event.location).split('\n')[0],
        calendar: calendar.name ?? '',
        color: calendar.color ?? 'leaf',
      });
    }
  }
  return events;
}
