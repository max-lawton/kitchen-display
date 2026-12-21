// Weather from Open-Meteo, which needs no key. The place and units come from config.json.
import { download } from '../../server/fetch.js';

const places = new Map(); // place name -> what the search found, so it is only looked up once

/** Finds a place such as "Boston, Massachusetts". The part after the comma picks between places with the same name. */
export async function findPlace(location) {
  if (places.has(location)) return places.get(location);
  const [city, ...rest] = String(location ?? '').split(',').map((part) => part.trim()).filter(Boolean);
  if (!city) throw new Error('add a "location" for the weather in config.json, such as "Boston, Massachusetts"');

  const search = new URLSearchParams({ name: city, count: '50', language: 'en' });
  const res = await download(`https://geocoding-api.open-meteo.com/v1/search?${search}`, { what: 'The place search' });
  const { results = [] } = await res.json();
  const place = results.find((result) => {
    const names = [result.admin1, result.admin2, result.country, result.country_code].filter(Boolean).map((n) => n.toLowerCase());
    return rest.every((part) => names.includes(part.toLowerCase()));
  });
  if (!place) throw new Error(`can't find "${location}". Write the city, then the full state or country name, such as "Boston, Massachusetts"`);
  places.set(location, place);
  return place;
}

// Open-Meteo reports conditions as WMO code numbers.
function condition(code, isNight = false) {
  if (code <= 1) return isNight ? 'clear-night' : 'clear';
  if (code === 2) return isNight ? 'partly-cloudy-night' : 'partly-cloudy';
  if (code === 3) return 'cloudy';
  if (code <= 48) return 'fog';
  if (code <= 67) return 'rain';
  if (code <= 77) return 'snow';
  if (code <= 82) return 'rain';
  if (code <= 86) return 'snow';
  return 'storm';
}

export default {
  async load({ settings }) {
    const place = await findPlace(settings.location);
    const query = new URLSearchParams({
      latitude: place.latitude,
      longitude: place.longitude,
      current: 'temperature_2m,apparent_temperature,weather_code,is_day',
      daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max',
      temperature_unit: settings.units === 'celsius' ? 'celsius' : 'fahrenheit',
      timezone: 'auto',
      forecast_days: Math.min(16, Math.max(1, Math.round(settings.days ?? 5))),
    });
    const res = await download(`https://api.open-meteo.com/v1/forecast?${query}`, { what: 'The weather service' });
    const { current, daily } = await res.json();
    return {
      now: {
        temp: Math.round(current.temperature_2m),
        feelsLike: Math.round(current.apparent_temperature),
        condition: condition(current.weather_code, current.is_day === 0),
      },
      days: daily.time.map((date, i) => ({
        date, // such as "2026-12-20"
        low: Math.round(daily.temperature_2m_min[i]),
        high: Math.round(daily.temperature_2m_max[i]),
        condition: condition(daily.weather_code[i]),
        rainChance: daily.precipitation_probability_max[i] ?? 0,
      })),
    };
  },
};
