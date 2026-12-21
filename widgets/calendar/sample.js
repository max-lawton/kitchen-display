// Example events, shown until a calendar link is added to .env.
export function sampleEvents() {
  const today = new Date();
  const at = (day, hour = 0, minute = 0) =>
    new Date(today.getFullYear(), today.getMonth(), today.getDate() + day, hour, minute).toISOString();
  const event = (title, start, end, calendar, color, location = '') =>
    ({ title, start, end, allDay: false, location, calendar, color });
  const allDay = (title, day, calendar, color) =>
    ({ title, start: at(day), end: at(day + 1), allDay: true, location: '', calendar, color });

  const events = [
    event('School run', at(0, 8, 0), at(0, 8, 30), 'Family', 'leaf'),
    event('Dentist', at(0, 15, 30), at(0, 16, 15), 'Alex', 'blue', 'Main Street'),
    event('Dinner with the neighbors', at(0, 18, 30), at(0, 21, 0), 'Family', 'leaf'),
    allDay('Recycling out', 1, 'Home', 'mustard'),
    event('Swimming lesson', at(1, 16, 0), at(1, 17, 0), 'Sam', 'tomato', 'Community pool'),
    event('Call the plumber', at(1, 17, 30), at(1, 17, 45), 'Home', 'mustard'),
    event('Grocery delivery', at(2, 9, 0), at(2, 10, 0), 'Home', 'mustard'),
    event('Book club', at(2, 19, 30), at(2, 21, 30), 'Alex', 'blue', 'Library'),
    allDay('Grandma visiting', 4, 'Family', 'leaf'),
    event('Haircut', at(4, 11, 0), at(4, 11, 45), 'Sam', 'tomato'),
    event('Soccer practice', at(5, 10, 0), at(5, 11, 30), 'Sam', 'tomato', 'Park field 2'),
  ];
  return events;
}
