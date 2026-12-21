import { el } from '/js/dom.js';
import { fitItems } from '/js/fit.js';
import { icon, label } from './icons.js';

export default {
  needsData: true,
  everyMinute: true, // so "Today" moves on at midnight

  render(body, { data, locale }) {
    const { now } = data;
    const midnight = new Date().setHours(0, 0, 0, 0);
    const days = data.days
      .map((day) => ({ ...day, date: new Date(`${day.date}T00:00`) }))
      .filter((day) => day.date >= midnight);
    const coldest = Math.min(...days.map((day) => day.low));
    const range = Math.max(...days.map((day) => day.high)) - coldest || 1;
    const weekday = new Intl.DateTimeFormat(locale, { weekday: 'short' });

    const rows = days.map((day) => {
      const bar = el('span', 'weather-bar', el('span'));
      bar.firstChild.style.left = `${((day.low - coldest) / range) * 100}%`;
      bar.firstChild.style.right = `${100 - ((day.high - coldest) / range) * 100}%`;
      return el('li', 'weather-day',
        el('span', '', day.date.getTime() === midnight ? 'Today' : weekday.format(day.date)),
        icon(day.condition),
        el('span', 'weather-rain', day.rainChance >= 20 ? `${day.rainChance}%` : ''),
        el('span', 'weather-low', `${day.low}°`),
        bar,
        el('span', 'weather-high', `${day.high}°`),
      );
    });
    const list = el('ul', 'weather-days', ...rows);

    body.replaceChildren(
      el('div', 'weather',
        el('div', 'weather-now',
          icon(now.condition),
          el('p', 'weather-temp', `${now.temp}°`),
          el('p', 'weather-words', el('strong', '', label(now.condition)), el('br'), `Feels like ${now.feelsLike}°`),
        ),
        list,
      ),
    );
    fitItems(list, rows);
  },
};
