import { normalizeStudySearch } from '../study-search.mjs';

const categories = document.getElementById('technique-categories');
const search = document.getElementById('technique-search');
const results = document.getElementById('technique-results');
const status = document.getElementById('technique-status');
const categoryTitles = new Map([
  ['考題', '1.先看考題'],
  ['文章', '2.再讀文章'],
  ['選項', '3.末辨選項'],
]);
const escape = value => String(value).replace(/[&<>"']/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[character]));

async function initialize() {
  const response = await fetch('./data.json');
  if (!response.ok) throw new Error('Reading techniques could not be loaded');
  const techniques = new Map(await response.json());
  const defaultCategory = categoryTitles.keys().next().value;
  let activeCategory;

  for (const [category, title] of categoryTitles) {
    const total = techniques.get(category).reduce((count, [, items]) => count + items.length, 0);
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'study-button';
    button.dataset.category = category;
    const count = document.createElement('span');
    count.textContent = `${total}項`;
    button.append(title, count);
    categories.append(button);
  }

  function render() {
    for (const button of categories.children) {
      button.setAttribute('aria-pressed', String(button.dataset.category === activeCategory));
    }
    const query = normalizeStudySearch(search.value);
    const numberQuery = /^\d+$/.test(query);
    const categoryTitle = categoryTitles.get(activeCategory);
    let count = 0;
    results.innerHTML = techniques.get(activeCategory).map(([group, items]) => {
      const groupTitle = group.replace(/^\d+(?=-\d+\s)/, categoryTitle[0]);
      const matches = query ? items.filter(([number, title, method, direction]) => numberQuery
        ? Number(query) === number : normalizeStudySearch(`${group} ${groupTitle} ${title} ${method} ${direction}`).includes(query)) : items;
      if (!matches.length) return '';
      count += matches.length;
      return `<details${query ? ' open' : ''}>
        <summary>${escape(groupTitle)} <span class="technique-group-count">${matches.length}項</span></summary>
        <ol class="technique-list" role="list">
          ${matches.map(([number, title, method, direction]) => `
            <li class="technique-item" data-reading-technique="${number}" value="${number}">
              <span class="technique-number">${number}</span>
              <div>
                <h2 class="technique-title">${escape(title)}</h2>
                <p class="technique-method">${escape(method)}</p>
                <p class="technique-direction">命題方向 ${escape(direction)}</p>
              </div>
            </li>`).join('')}
        </ol>
      </details>`;
    }).join('');
    status.textContent = count ? `${categoryTitle}　${count} 項技巧`
      : '本類沒有符合的技巧。可改用其他字詞或切換分類。';
  }

  function readLocation() {
    const params = new URLSearchParams(location.search);
    const category = params.get('category');
    activeCategory = categoryTitles.has(category) ? category : defaultCategory;
    search.value = params.get('q') ?? '';
    render();
  }

  function writeLocation(replace) {
    const url = new URL(location.href);
    if (activeCategory === defaultCategory) url.searchParams.delete('category');
    else url.searchParams.set('category', activeCategory);
    if (search.value.trim()) url.searchParams.set('q', search.value.trim());
    else url.searchParams.delete('q');
    if (replace) history.replaceState(null, '', url);
    else history.pushState(null, '', url);
    render();
  }

  categories.addEventListener('click', event => {
    const button = event.target.closest('[data-category]');
    if (!button || button.dataset.category === activeCategory) return;
    activeCategory = button.dataset.category;
    writeLocation(false);
  });
  search.addEventListener('input', () => writeLocation(true));
  window.addEventListener('popstate', readLocation);
  search.disabled = false;
  readLocation();
}

initialize().catch(error => {
  console.error(error);
  status.textContent = '暫時無法讀取解題技巧，請重新整理頁面。';
});
