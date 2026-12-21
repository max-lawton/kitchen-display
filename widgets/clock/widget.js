import { el } from '/js/dom.js';

export default {
  feature: true,
  everyMinute: true,

  render(body, { locale, hour12 }) {
    const now = new Date();
    const parts = new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit', hour12 }).formatToParts(now);
    const period = parts.find((part) => part.type === 'dayPeriod')?.value ?? '';
    const time = parts.filter((part) => part.type !== 'dayPeriod').map((part) => part.value).join('').trim();

    body.replaceChildren(
      el('div', 'clock',
        el('p', 'clock-time', time, period && el('span', 'clock-period', period)),
        el('p', 'clock-date', new Intl.DateTimeFormat(locale, { weekday: 'long', month: 'long', day: 'numeric' }).format(now)),
      ),
    );
  },
};
