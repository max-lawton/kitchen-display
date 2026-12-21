import { findFeed } from './server.js';

export default {
  title: 'News',
  fields: () => [
    {
      id: 'feeds',
      label: 'Sites',
      type: 'list',
      hint: 'Website, such as theverge.com',
      name: (feed) => feed.name,
      async create(text, feeds) {
        const feed = await findFeed(text);
        if (feeds.some(({ url }) => url === feed.url)) throw new Error(`"${feed.name}" is already in the list`);
        return feed;
      },
    },
    { id: 'secondsPerPage', label: 'Change headlines every', type: 'choice', options: [[10, '10 seconds'], [20, '20 seconds'], [30, '30 seconds'], [60, 'minute'], [300, '5 minutes']] },
  ],
};
