const colors = [['tomato', 'Red'], ['mustard', 'Yellow'], ['leaf', 'Green'], ['blue', 'Blue']];

export default {
  title: 'Calendar',
  fields: ({ calendars = [] }) => [
    { id: 'daysAhead', label: 'Show the next', type: 'choice', options: [[1, 'day'], [3, '3 days'], [7, '7 days'], [14, '2 weeks'], [30, '30 days']] },
    ...calendars.flatMap((calendar, i) => {
      const which = calendars.length > 1 ? `Calendar ${i + 1}` : 'Calendar';
      return [
        { id: `calendars.${i}.name`, label: `${which} name`, type: 'text', optional: true, hint: 'Shown under each event' },
        { id: `calendars.${i}.color`, label: `${which} color`, type: 'choice', options: colors },
      ];
    }),
  ],
};
