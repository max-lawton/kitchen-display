export default {
  title: 'Photos',
  fields: () => [
    { id: 'secondsPerPhoto', label: 'Change photo every', type: 'choice', options: [[5, '5 seconds'], [10, '10 seconds'], [20, '20 seconds'], [30, '30 seconds'], [60, 'minute'], [300, '5 minutes'], [900, '15 minutes']] },
    { id: 'shuffle', label: 'Shuffle', type: 'toggle' },
    { id: 'maxPhotos', label: 'Photos kept per album', type: 'choice', options: [50, 100, 200, 300, 500, 1000, 2000].map((count) => [count, String(count)]) },
  ],
};
