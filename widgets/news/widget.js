import { el } from '/js/dom.js';
import { fitItems } from '/js/fit.js';

let position = 0; // the headline at the top, kept between redraws
let topStory = null;

export default {
  needsData: true,

  render(body, { data, settings }) {
    const { headlines } = data;
    if (!headlines.length) {
      body.replaceChildren(el('p', 'message', settings.feeds?.length ? 'No headlines right now.' : 'Add a news feed in config.json.'));
      return undefined;
    }
    // Start over when there is a new top story.
    if (headlines[0].title !== topStory) {
      topStory = headlines[0].title;
      position = 0;
    }

    let timer;
    function showPage() {
      const inOrder = headlines.map((_, i) => headlines[(position + i) % headlines.length]);
      const rows = inOrder.map((item) => el('li', '',
        el('span', 'news-title', item.title),
        el('span', 'news-source', item.source),
      ));
      const list = el('ul', 'news', ...rows);
      body.replaceChildren(list);
      fitItems(list, rows);

      const shown = list.children.length;
      if (shown === headlines.length) return; // everything fits
      timer = setTimeout(() => {
        position = (position + shown) % headlines.length;
        showPage();
      }, Math.max(settings.secondsPerPage ?? 20, 5) * 1000);
    }
    showPage();
    return () => clearTimeout(timer);
  },
};
