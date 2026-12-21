import { el } from '/js/dom.js';
import { fitItems } from '/js/fit.js';

const colors = ['tomato', 'mustard', 'leaf', 'blue'];
const startOfDay = (date, offset = 0) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + offset);

export default {
  needsData: true,
  everyMinute: true, // so finished events drop off and "Now" stays right

  render(body, { data, locale, hour12 }) {
    const now = new Date();
    const today = startOfDay(now);
    const time = new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit', hour12 });

    // Group what's left by day. An event that began earlier is listed under today.
    const days = new Map([[today.getTime(), []]]);
    const upcoming = data.events
      .map((event) => ({ ...event, start: new Date(event.start), end: new Date(event.end) }))
      .filter((event) => event.end > now)
      .sort((a, b) => a.start - b.start || b.allDay - a.allDay);
    for (const event of upcoming) {
      const day = Math.max(startOfDay(event.start).getTime(), today.getTime());
      if (!days.has(day)) days.set(day, []);
      days.get(day).push(event);
    }

    // Say when an event ends if it is happening now or lasts several days.
    const until = (event) => {
      if (!event.allDay) return event.start <= now && `until ${time.format(event.end)}`;
      const lastDay = startOfDay(event.end, -1);
      return lastDay > startOfDay(event.start) && lastDay > today
        && `until ${new Intl.DateTimeFormat(locale, { weekday: 'long' }).format(lastDay)}`;
    };

    const rows = [];
    const list = el('div', 'calendar-days', ...[...days].map(([day, events]) => {
      const items = events.map((event) => {
        const running = !event.allDay && event.start <= now;
        const dot = el('i', 'calendar-dot');
        dot.style.background = `var(--${colors.includes(event.color) ? event.color : 'leaf'})`;
        const row = el('li', running ? 'calendar-event is-now' : 'calendar-event',
          el('span', 'calendar-time', event.allDay ? 'All day' : running ? 'Now' : time.format(event.start)),
          dot,
          el('span', 'calendar-what',
            el('span', 'calendar-title', event.title),
            el('span', 'calendar-detail', [event.calendar, until(event), event.location].filter(Boolean).join(', ')),
          ),
        );
        rows.push(row);
        return row;
      });
      return el('section', 'calendar-day',
        dayLabel(new Date(day), today, locale),
        items.length ? el('ul', '', ...items) : el('p', 'calendar-empty', 'Nothing else today'),
      );
    }));

    const more = el('p', 'calendar-more');
    more.hidden = true;
    body.replaceChildren(el('div', 'calendar', list, more));

    fitItems(list, rows, (count) => {
      more.hidden = false;
      more.textContent = `${count} more coming up`;
      list.querySelectorAll('.calendar-day').forEach((day) => {
        if (!day.querySelector('.calendar-event, .calendar-empty')) day.remove();
      });
    });
  },
};

function dayLabel(date, today, locale) {
  const format = (options) => new Intl.DateTimeFormat(locale, options).format(date);
  const isToday = date.getTime() === today.getTime();
  const isTomorrow = date.getTime() === startOfDay(today, 1).getTime();
  return el('h2', isToday ? 'calendar-label is-today' : 'calendar-label',
    isToday ? 'Today' : isTomorrow ? 'Tomorrow' : format({ weekday: 'long' }),
    el('span', '', format({ month: 'short', day: 'numeric' })),
  );
}
