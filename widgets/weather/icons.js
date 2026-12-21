// Weather icons drawn on a 48x48 grid. Colors come from the theme.
const cloud = '<path d="M14 36a8 8 0 0 1-.6-16A11.5 11.5 0 0 1 35.6 18 9 9 0 0 1 35 36Z" fill="var(--muted)"/>';
const raisedCloud = `<g transform="translate(0 -7)">${cloud}</g>`;
const rays = (cx, cy, inner, outer) => Array.from({ length: 8 }, (_, i) => {
  const a = (i * Math.PI) / 4;
  return `<path d="M${cx + Math.cos(a) * inner} ${cy + Math.sin(a) * inner}L${cx + Math.cos(a) * outer} ${cy + Math.sin(a) * outer}"/>`;
}).join('');
const sun = (cx, cy, r) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="var(--mustard)"/>`
  + `<g stroke="var(--mustard)" stroke-width="3" stroke-linecap="round">${rays(cx, cy, r + 4, r + 8)}</g>`;
const moon = (x, y, size) => `<path transform="translate(${x} ${y}) scale(${size})" d="M8 -10A12 12 0 1 0 11 7 10 10 0 0 1 8 -10Z" fill="var(--mustard)"/>`;
const drops = '<g stroke="var(--blue)" stroke-width="3" stroke-linecap="round"><path d="M16 34l-3 8M25 34l-3 8M34 34l-3 8"/></g>';
const flakes = '<g fill="var(--blue)"><circle cx="14" cy="36" r="2.4"/><circle cx="24" cy="40" r="2.4"/><circle cx="34" cy="36" r="2.4"/></g>';

const conditions = {
  clear: ['Clear', sun(24, 24, 10)],
  'partly-cloudy': ['Partly cloudy', `${sun(31, 17, 7)}<g transform="translate(-3 5)">${cloud}</g>`],
  'clear-night': ['Clear', moon(24, 24, 1.25)],
  'partly-cloudy-night': ['Partly cloudy', `${moon(32, 16, 0.9)}<g transform="translate(-3 5)">${cloud}</g>`],
  cloudy: ['Cloudy', cloud],
  fog: ['Fog', `${raisedCloud}<g stroke="var(--muted)" stroke-width="3" stroke-linecap="round"><path d="M10 35h28M14 42h20"/></g>`],
  rain: ['Rain', raisedCloud + drops],
  snow: ['Snow', raisedCloud + flakes],
  storm: ['Thunderstorms', `${raisedCloud}<path d="M26 27l-8 10h6l-2 9 9-12h-6l3-7z" fill="var(--mustard)"/>`],
};

export const label = (condition) => (conditions[condition] ?? conditions.cloudy)[0];

export function icon(condition) {
  const holder = document.createElement('div');
  holder.innerHTML = `<svg class="weather-icon" viewBox="0 0 48 48" aria-hidden="true">${(conditions[condition] ?? conditions.cloudy)[1]}</svg>`;
  return holder.firstChild;
}
