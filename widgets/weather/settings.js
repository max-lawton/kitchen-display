import { findPlace } from './server.js';

export default {
  title: 'Weather',
  fields: () => [
    {
      id: 'location',
      label: 'City',
      type: 'text',
      hint: 'City, then the full state or country name',
      async check(text) {
        // Save the full name of the place that was found, so a mix-up is easy to spot.
        const place = await findPlace(text);
        for (const region of [place.admin1, place.country]) {
          const full = [place.name, region].filter(Boolean).join(', ');
          const again = await findPlace(full).catch(() => null);
          if (again?.id === place.id) return full;
        }
        const where = [place.name, place.admin1, place.country].filter(Boolean).join(', ');
        throw new Error(`the closest match is ${where}. Check the spelling, and add the state or country`);
      },
    },
    { id: 'units', label: 'Temperature', type: 'choice', options: [['fahrenheit', '°F'], ['celsius', '°C']] },
    { id: 'days', label: 'Forecast', type: 'choice', options: [3, 4, 5, 6, 7].map((days) => [days, `${days} days`]) },
  ],
};
