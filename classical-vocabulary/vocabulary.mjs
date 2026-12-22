import { normalizeStudySearch } from '../study-search.mjs';

const search = document.getElementById('vocab-search');
const count = document.getElementById('vocab-count');
const table = document.getElementById('vocab-table');
const params = new URLSearchParams(location.search);
search.value = (params.get('q') ?? '').slice(0, search.maxLength);

function groupBySense(entries) {
  return entries.map(([term, examples, frequency, conciseId, revisedId], index) => {
    const senses = new Map();
    for (const [meaning, quote, year, number, kind, highlights] of examples) {
      const key = JSON.stringify([kind, meaning]);
      if (!senses.has(key)) senses.set(key, { kind, meaning, examples: [] });
      senses.get(key).examples.push({ quote, year, number, highlights });
    }
    for (const sense of senses.values()) {
      sense.examples.sort((first, second) => second.year - first.year || first.number - second.number);
    }
    return { term, number: index + 1, frequency, conciseId, revisedId, senses: [...senses.values()] };
  });
}

function filterEntries(entries, value) {
  const query = normalizeStudySearch(value);
  const exactMatch = entries.find(({ term }) => normalizeStudySearch(term) === query);
  if (exactMatch) return [exactMatch];

  const matches = text => normalizeStudySearch(text).includes(query);
  return entries.map(entry => ({
    ...entry,
    senses: matches(entry.term) ? entry.senses : entry.senses.filter(({ kind, meaning, examples }) =>
      matches(kind) || matches(meaning) || examples.some(({ quote }) => matches(quote))
    ),
  })).filter(({ senses }) => senses.length);
}

function addField(row, element, role, label) {
  const field = document.createElement(element);
  field.setAttribute('role', role);
  const hint = document.createElement('span');
  hint.className = 'vocab-label';
  hint.setAttribute('aria-hidden', 'true');
  hint.textContent = label;
  field.append(hint);
  row.append(field);
  return field;
}

function renderExample(term, { quote, year, number, highlights }) {
  const item = document.createElement('li');
  const question = document.createElement('a');
  const route = new URLSearchParams({
    view: 'questions', year, q: `${year}/${number}`, from: 'vocab', term, vocabSearch: search.value,
  });
  question.href = `../#${route}`;
  question.textContent = `${year}-${number}`;
  item.append(question, '：');
  for (const [index, part] of quote.split(term).entries()) {
    if (index > 0) {
      if (highlights?.includes(index - 1) ?? true) {
        const mark = document.createElement('mark');
        mark.textContent = term;
        item.append(mark);
      } else {
        item.append(term);
      }
    }
    item.append(part);
  }
  return item;
}

function renderVocabulary(entries) {
  const visibleEntries = filterEntries(entries, search.value);
  const groups = document.createDocumentFragment();
  let exampleCount = 0;

  for (const { term, number, frequency, conciseId, revisedId, senses } of visibleEntries) {
    const group = document.createElement('tbody');
    group.setAttribute('role', 'rowgroup');

    for (const [index, { kind, meaning, examples }] of senses.entries()) {
      const row = document.createElement('tr');
      row.setAttribute('role', 'row');
      if (index === 0) {
        const word = addField(row, 'th', 'rowheader', '字詞');
        word.id = `term-${term}`;
        word.className = 'vocab-term';
        word.scope = 'rowgroup';
        word.rowSpan = senses.length;
        word.tabIndex = -1;
        const termLine = document.createElement('span');
        termLine.className = 'vocab-term-line';
        const entryNumber = document.createElement('span');
        entryNumber.className = 'vocab-term-number';
        entryNumber.textContent = `${number}.`;
        termLine.append(entryNumber, term);
        if (frequency !== undefined) {
          const frequencyLabel = document.createElement('span');
          frequencyLabel.className = 'vocab-term-frequency';
          frequencyLabel.textContent = `${frequency} 次`;
          termLine.append(frequencyLabel);
        }
        word.append(termLine);
        const dictionaries = [
          [conciseId, '國語辭典簡編本', `https://dict.concised.moe.edu.tw/dictView.jsp?ID=${conciseId}&q=1`],
          [revisedId, '重編國語辭典', `https://dict.revised.moe.edu.tw/dictView.jsp?ID=${revisedId}&la=0&powerMode=0`],
        ];
        for (const [id, label, href] of dictionaries) {
          if (!id) continue;
          const dictionaryLink = document.createElement('a');
          dictionaryLink.className = 'vocab-dictionary-link';
          dictionaryLink.href = href;
          dictionaryLink.target = '_blank';
          dictionaryLink.rel = 'noopener';
          dictionaryLink.textContent = label;
          dictionaryLink.setAttribute('aria-label', `查詢「${term}」的教育部《${label}》條目`);
          word.append(dictionaryLink);
        }
      }
      addField(row, 'td', 'cell', '詞性').append(kind);
      addField(row, 'td', 'cell', '解釋').append(meaning);
      const list = document.createElement('ul');
      list.append(...examples.map(example => renderExample(term, example)));
      addField(row, 'td', 'cell', '試題範例').append(list);
      group.append(row);
      exampleCount += examples.length;
    }
    groups.append(group);
  }

  for (const body of [...table.tBodies]) body.remove();
  table.append(groups);
  table.hidden = !visibleEntries.length;
  count.textContent = visibleEntries.length
    ? `${visibleEntries.length} 個字詞 · ${exampleCount} 則原卷用例`
    : '找不到符合的文言字詞。';
}

async function initialize() {
  try {
    const response = await fetch('./data.json');
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const entries = groupBySense(await response.json());
    renderVocabulary(entries);

    search.addEventListener('input', () => {
      const url = new URL(location.href);
      if (search.value) url.searchParams.set('q', search.value);
      else url.searchParams.delete('q');
      url.searchParams.delete('term');
      history.replaceState(history.state, '', url);
      renderVocabulary(entries);
    });
    search.disabled = false;

    const selectedTerm = params.get('term');
    const selectedWord = selectedTerm && document.getElementById(`term-${selectedTerm}`);
    if (selectedWord) {
      selectedWord.focus({ preventScroll: true });
      selectedWord.scrollIntoView({ block: 'start' });
    }
  } catch (error) {
    console.error('Unable to load the vocabulary index.', error);
    count.textContent = '讀取字詞時發生錯誤。請重新整理頁面，或下載 Word 閱讀完整索引。';
  }
}

initialize();
