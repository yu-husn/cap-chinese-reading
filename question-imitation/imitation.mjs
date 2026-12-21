import { buildImitationPrompt, buildReviewPrompt } from './prompts.mjs';

const checklist = [
  '題幹所表達的意思完整而清楚',
  '題幹只敘述一個明確的問題，不會同時包含太多概念',
  '題幹沒有出現與答題無關的訊息',
  '題幹沒有提供正確答案的暗示性線索',
  '題幹的敘述方式能被國中生所理解',
  '題幹中若使用到否定用語，已加註雙底線標明',
  '正確答案只有一個，並且沒有爭議性',
  '選項的意義相互獨立，彼此沒有邏輯上的關連',
  '每個選項長度相近',
  '每個選項在詞語上的表達方式類似',
  '錯誤選項皆具有誘答力',
  '沒有「以上皆是」和「以上皆非」的選項',
  '題幹及選項的敘述方式避免直接抄襲課本',
  '試題能測量到國文學科之基本的、重要的能力',
  '試題的取材符合教材涵蓋的重要概念',
  '試題不對任何族群造成歧視，亦不為特定族群所熟悉',
  '試題沒有在坊間的參考書或補習班講義中出現過',
  '試題沒有在任何大、小型考試中出現過',
  '試題須能切合該題的評量目標',
  '選項與題幹的文法要一致，邏輯上要能連貫',
];

const byId = id => document.getElementById(id);
const form = byId('imitation-form');
const year = byId('exam-year');
const question = byId('exam-question');
const targetFields = Object.fromEntries(['difficulty', 'topic', 'format', 'mode', 'direction'].map(id => [id, byId(id)]));
const distractorFields = byId('distractor-fields');
const addDistractor = byId('add-distractor');
const referenceStatus = byId('reference-status');
const output = byId('imitation-output');
const prompt = byId('imitation-prompt');
let generatedConditions;

function fillOptions(select, options) {
  select.replaceChildren(select.options[0], ...options.map(([value, label]) => new Option(label, value)));
  select.value = '';
}

function selectedLabel(select) {
  return select.value ? select.selectedOptions[0].textContent : '';
}

async function copyPrompt(text, status) {
  try {
    await navigator.clipboard.writeText(text.value);
    status.textContent = '已複製指令。';
  } catch {
    text.focus();
    text.select();
    status.textContent = '指令已選取，可用複製快捷鍵複製。';
  }
}

function initializeChecklist() {
  const list = byId('checklist');
  for (const item of checklist) {
    const row = document.createElement('li');
    const label = document.createElement('label');
    const text = document.createElement('span');
    text.textContent = item;
    const select = document.createElement('select');
    select.append(new Option('待確認', ''), new Option('符合', 'yes'), new Option('需修訂', 'revise'));
    label.append(text, select);
    row.append(label);
    list.append(row);
  }

  function updateStatus() {
    const responses = [...list.querySelectorAll('select')].map(select => select.value);
    const passed = responses.filter(value => value === 'yes').length;
    const revisions = responses.filter(value => value === 'revise').length;
    byId('checklist-status').textContent = `符合 ${passed} 項／需修訂 ${revisions} 項／待確認 ${checklist.length - passed - revisions} 項`;
  }
  updateStatus();
  list.addEventListener('change', updateStatus);

  const draft = byId('draft');
  const review = byId('review-prompt');
  const reviewStatus = byId('review-status');
  draft.addEventListener('input', () => {
    draft.setCustomValidity('');
    byId('review-output').hidden = true;
    reviewStatus.textContent = '';
    for (const select of list.querySelectorAll('select')) select.value = '';
    updateStatus();
  });
  byId('review-form').addEventListener('submit', event => {
    event.preventDefault();
    if (!draft.value.trim()) {
      draft.setCustomValidity('請先貼上要檢核的仿作草稿。');
      draft.reportValidity();
      return;
    }
    review.value = buildReviewPrompt(draft.value.trim(), checklist, generatedConditions);
    byId('review-output').hidden = false;
    reviewStatus.textContent = '';
    review.focus();
  });
  byId('copy-review').addEventListener('click', () => copyPrompt(review, reviewStatus));
}

function initializeImitation(data) {
  const formats = new Map(data.formats);
  const modes = new Map(data.modes);
  const directions = new Map(data.directions);
  const designs = new Map(data.distractors);
  let reference = null;

  fillOptions(year, data.years.map(value => [value, `${value} 年`]));
  fillOptions(targetFields.topic, data.topics.map(value => [value, value]));
  fillOptions(targetFields.format, data.formats);
  fillOptions(targetFields.mode, data.modes);
  fillOptions(targetFields.direction, data.directions);

  const designSelects = () => [...distractorFields.querySelectorAll('select')];
  function addDesignSelect() {
    const label = document.createElement('label');
    const select = document.createElement('select');
    const placeholder = new Option('選擇錯答設計', '');
    label.className = 'study-field';
    select.id = `distractor-${designSelects().length + 1}`;
    select.setAttribute('aria-describedby', 'distractor-help');
    label.htmlFor = select.id;
    label.append(`錯答設計 ${designSelects().length + 1}`, select);
    select.append(placeholder);
    fillOptions(select, data.distractors);
    distractorFields.append(label);
    return select;
  }

  function updateDesignChoices() {
    const selects = designSelects();
    const selected = new Set(selects.map(select => select.value).filter(Boolean));
    for (const select of selects) {
      select.setCustomValidity('');
      for (const option of select.options) {
        option.disabled = option.value !== select.value && selected.has(option.value);
      }
    }
    addDistractor.disabled = selects.length >= designs.size;
    byId('distractor-count').textContent = `已選 ${selected.size} 種`;
  }

  function loadDesigns(values) {
    distractorFields.replaceChildren();
    for (let index = 0; index < Math.max(3, values.length); index++) {
      addDesignSelect().value = values[index] ?? '';
    }
    updateDesignChoices();
  }

  function renderReference() {
    reference = data.questions[year.value]?.find(entry => entry.number === Number(question.value)) ?? null;
    const labels = byId('reference-tags');
    labels.replaceChildren();
    byId('reference-info').hidden = !reference;
    const values = [reference?.difficulty, reference?.topic, reference?.primaryFormat ?? reference?.formats[0],
      reference?.modes[0], reference?.direction];
    Object.values(targetFields).forEach((select, index) => { select.value = values[index] ?? ''; });
    loadDesigns(reference?.distractors ?? []);
    if (!reference) {
      referenceStatus.textContent = '選定年度和題號後，會套用本站已有的標籤。';
      return;
    }

    const numberLabel = `第 ${reference.number} 題`;
    const title = reference.title === numberLabel ? '' : ` · ${reference.title}`;
    byId('reference-title').textContent = `${year.value} 年${numberLabel}${title}`;
    const link = new URLSearchParams({ view: 'questions', year: year.value, q: `${year.value}/${reference.number}` });
    byId('reference-link').href = `../#${link}`;
    const tags = [
      `通過率 ${reference.rate}%（${reference.difficulty}）`,
      reference.knowledge ? `語文知識 · ${reference.knowledge}` : `閱讀理解${reference.assessment ? `（${reference.assessment}）` : ''}`,
      reference.topic, ...reference.formats.map(value => formats.get(value)), ...reference.expressionTags,
      directions.get(reference.direction), ...reference.distractorTags,
    ];
    for (const tag of new Set(tags.filter(Boolean))) {
      const item = document.createElement('li');
      item.textContent = tag;
      labels.append(item);
    }
    const notes = [];
    if (values.some(value => !value)) notes.push('原題未標記的條件請從下拉選單補選。');
    if (reference.formats.length > 1 || reference.modes.length > 1) {
      notes.push('原題的多項標籤列在下方。仿作條件先帶入一項，可自行調整。');
    }
    if (reference.distractors.length < 3) notes.push('錯答設計請補足三種。');
    referenceStatus.textContent = notes.join('');
  }

  function loadQuestionOptions(selected = '') {
    const questions = data.questions[year.value] ?? [];
    fillOptions(question, questions.map(({ number, title }) => [
      String(number), title === `第 ${number} 題` ? title : `第 ${number} 題 · ${title}`,
    ]));
    question.disabled = !questions.length;
    question.value = selected;
    renderReference();
  }

  function writeLocation() {
    const url = new URL(location.href);
    if (year.value) url.searchParams.set('year', year.value);
    else url.searchParams.delete('year');
    if (question.value) url.searchParams.set('question', question.value);
    else url.searchParams.delete('question');
    history.replaceState(history.state, '', url);
  }

  year.addEventListener('change', () => { loadQuestionOptions(); writeLocation(); });
  question.addEventListener('change', () => { renderReference(); writeLocation(); });
  distractorFields.addEventListener('change', updateDesignChoices);
  addDistractor.addEventListener('click', () => {
    addDesignSelect().focus();
    updateDesignChoices();
  });
  form.addEventListener('change', () => { output.hidden = true; });

  form.addEventListener('submit', event => {
    event.preventDefault();
    const selects = designSelects();
    const selected = [...new Set(selects.map(select => select.value).filter(Boolean))];
    if (selected.length < 3) {
      const empty = selects.find(select => !select.value);
      empty.setCustomValidity('請選擇至少三種不同的錯答設計。');
      empty.reportValidity();
      return;
    }
    const image = Boolean(byId('image').value);
    generatedConditions = {
      ...Object.fromEntries(Object.entries(targetFields).map(([key, select]) => [key, selectedLabel(select)])),
      distractors: selected.map(value => designs.get(value)),
    };
    prompt.value = buildImitationPrompt({
      ...generatedConditions,
      reference: reference && { ...reference, year: year.value, rate: `${reference.rate}%` },
      creative: selectedLabel(byId('creative')),
      image,
      verse: Boolean(byId('verse').value),
    }, checklist);
    byId('image-helper').hidden = !image;
    byId('imitation-status').textContent = '';
    output.hidden = false;
    prompt.focus();
  });
  byId('copy-imitation').addEventListener('click', () => copyPrompt(prompt, byId('imitation-status')));

  const params = new URLSearchParams(location.search);
  year.value = data.years.includes(params.get('year')) ? params.get('year') : '';
  loadQuestionOptions(params.get('question') ?? '');
  byId('imitation-controls').disabled = false;
}

initializeChecklist();
try {
  const response = await fetch('./data.json');
  if (!response.ok) throw new Error('Could not load exam data');
  initializeImitation(await response.json());
} catch (error) {
  console.error(error);
  referenceStatus.textContent = '目前無法載入歷屆考題。請重新整理頁面。';
}
