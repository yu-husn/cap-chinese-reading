import { normalizeStudySearch } from '../study-search.mjs';

const subjects = new Map([
  ['', '全部'],
  ['history', '歷史'],
  ['geography', '地理'],
  ['civics', '公民'],
]);
const stepLabels = ['1.先看考題', '2.再讀資料', '3.末辨選項'];
const publishers = new Map([['hanlin', '翰林'], ['kang', '康軒'], ['nani', '南一']]);
const sourceLabels = {
  archive: '心測中心 115 年會考官方資料',
  booklet: '社會科試題本',
  answers: '各科正式答案',
  analysis: '社會科逐題試題分析',
  rates: '各科通過率總表',
  curriculum: '教育部社會領域課綱',
};
const subjectChoices = document.querySelector('#subject-choices');
const unitFilter = document.querySelector('#social-unit');
const searchInput = document.querySelector('#social-search');
const questionList = document.querySelector('#social-questions');
const result = document.querySelector('#social-result');
const status = document.querySelector('#social-status');
const sourceLinks = document.querySelector('#social-source-links');
const collator = new Intl.Collator('zh-Hant-TW');
const escapeCodes = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

function escape(value) {
  return String(value).replace(/[&<>"']/g, char => escapeCodes[char]);
}

function externalLink(url, label) {
  return `<a href="${escape(url)}" target="_blank" rel="noopener">${escape(label)}</a>`;
}

function originalFigure(art, label) {
  const { file, width, height, pdfPage } = art.image;
  const image = `./originals/${file}`;
  return `
    <figure>
      <figcaption><span>${escape(label)}</span>
        <span class="social-original-links">
          ${externalLink(image, '放大原圖')}
          ${externalLink(`./115-social-booklet.pdf#page=${pdfPage}`, `原試題本第 ${pdfPage - 1} 頁`)}
        </span>
      </figcaption>
      <a href="${escape(image)}" target="_blank" rel="noopener" aria-label="${escape(`放大${label}`)}">
        <img src="${escape(image)}" width="${width}" height="${height}" alt="${escape(`${label}原卷影像`)}">
      </a>
      <details><summary>原卷文字轉錄</summary><p class="social-transcript">${escape(art.text)}</p></details>
    </figure>`;
}

function publisherExplanation(name, note, sources, officialAnswer) {
  if (!note) return `<section class="social-publisher"><h3>${name}詳解</h3><p class="study-source">本題待補解析原檔。</p></section>`;
  const source = sources[note.source];
  return `
    <section class="social-publisher">
      <h3>${name}${source.selection ? '選題解析摘要' : '詳解'}</h3>
      ${note.answer && note.answer !== officialAnswer ? `<p class="study-source">原檔標示（${escape(note.answer)}），官方答案為（${officialAnswer}）。</p>` : ''}
      ${note.paragraphs.map(paragraph => `<p>${escape(paragraph)}</p>`).join('')}
      <p class="study-source">${externalLink(source.url, source.title)}${note.page ? `，PDF 第 ${note.page} 頁` : ''}</p>
    </section>`;
}

function questionMarkup(question, data, previous, next) {
  const { number, subject, unit, theme, title, goal, rate, answer, codes, key, steps, explanation } = question;
  const group = data.groups[question.group];
  const publisherNotes = [...publishers].map(([id, name]) =>
    publisherExplanation(name, question.publisherNotes?.[id], data.publisherSources, answer)).join('');
  const button = (label, item) => `<button type="button" class="study-button"${item ? ` data-jump="${item.number}"` : ' disabled'}>${label}</button>`;
  return `
    <article class="social-question" aria-labelledby="current-question">
      <div class="social-question-heading">
        <div class="social-tags">
          <span class="social-tag" data-subject="${subject}">${subjects.get(subject)}</span>
          <span class="social-tag">${escape(unit)}</span>
        </div>
        <p class="social-rate">全體通過率 <strong>${rate.toFixed(2)}%</strong></p>
      </div>
      <h2 id="current-question" class="social-question-title" tabindex="-1"><span>第 ${number} 題</span>　${escape(title)}</h2>
      <section class="social-original" aria-labelledby="original-heading">
        <h3 id="original-heading">原題</h3>
        ${group ? originalFigure(group, `第 ${group.first}～${group.last} 題共用資料`) : ''}
        ${originalFigure(question, `第 ${number} 題`)}
      </section>
      <section class="social-guidance" aria-labelledby="guidance-heading">
        <h3 id="guidance-heading">本題關鍵技巧</h3>
        <p>${escape(key)}</p>
        <dl>${stepLabels.map((label, index) => `<div><dt>${label}</dt><dd>${escape(steps[index])}</dd></div>`).join('')}</dl>
      </section>
      <details class="social-answer">
        <summary>三家答案</summary>
        <p><strong>官方答案（${answer}）</strong></p>
        ${publisherNotes}
        <h3 class="social-site-explanation">本站解析</h3>
        <p>${escape(explanation)}</p>
      </details>
      <section class="social-curriculum" aria-labelledby="curriculum-heading">
        <h3 id="curriculum-heading">108 課綱對照</h3>
        <p class="social-objective">${escape(theme)}／${escape(unit)}</p>
        <p class="social-objective">官方評量目標　${escape(goal)}</p>
        <dl>${codes.map(code => {
          const entry = data.codes[code];
          return `<div><dt>${externalLink(`${data.sources.curriculum}#page=${entry.pdfPage}`, code)}</dt><dd>${escape(entry.text)}</dd></div>`;
        }).join('')}</dl>
      </section>
      <nav class="social-pagination" aria-label="上一題或下一題">
        ${button('← 上一題', previous)}
        ${button('下一題 →', next)}
      </nav>
    </article>`;
}

function matchesSearch(entry, search) {
  if (!search) return true;
  const numberQuery = search.match(/^(?:115-)?(?:第)?(\d{1,2})(?:題)?$/);
  return numberQuery ? entry.question.number === Number(numberQuery[1]) : entry.searchText.includes(search);
}

function setup(data) {
  const entries = data.questions.map(question => ({
    question,
    searchText: normalizeStudySearch([
      question.unit, question.theme, question.title, question.goal, question.text,
      data.groups[question.group]?.text ?? '',
      ...question.codes.map(code => `${code} ${data.codes[code].text}`),
    ].join(' ')),
  }));
  const counts = new Map([...subjects.keys()].map(subject => [
    subject, data.questions.filter(question => !subject || question.subject === subject).length,
  ]));
  let displayed = [];
  let state;

  function setURL(mode) {
    if (!mode) return;
    const url = new URL(location.href);
    for (const [key, value] of Object.entries(state)) {
      if (value) url.searchParams.set(key, value);
      else url.searchParams.delete(key);
    }
    if (url.href !== location.href) history[mode](null, '', url);
  }

  function render(mode, focusQuestion = false) {
    const units = Array.from(new Set(data.questions
      .filter(question => !state.subject || question.subject === state.subject)
      .map(question => question.unit))).sort(collator.compare);
    if (!units.includes(state.unit)) state.unit = '';
    if (unitFilter.dataset.subject !== state.subject) {
      unitFilter.innerHTML = '<option value="">全部單元</option>' +
        units.map(unit => `<option value="${escape(unit)}">${escape(unit)}</option>`).join('');
      unitFilter.dataset.subject = state.subject;
    }
    unitFilter.value = state.unit;
    for (const button of subjectChoices.querySelectorAll('button')) {
      button.setAttribute('aria-pressed', String(button.dataset.subject === state.subject));
    }

    const search = normalizeStudySearch(state.keyword);
    const matched = entries.filter(entry => {
      const { subject, unit } = entry.question;
      return (!state.subject || subject === state.subject)
        && (!state.unit || unit === state.unit)
        && matchesSearch(entry, search);
    }).map(entry => entry.question);
    const previousSelection = result.querySelector('#current-question')?.dataset.question;
    const current = matched.find(question => question.number === state.q) ?? matched[0];
    state.q = current?.number ?? 0;
    const index = matched.indexOf(current);
    setURL(mode);

    if (matched.length !== displayed.length || matched.some((item, position) => item !== displayed[position])) {
      questionList.innerHTML = matched.map(question => `
        <button type="button" data-question="${question.number}" aria-label="第 ${question.number} 題">${question.number}</button>`).join('');
      displayed = matched;
    }
    for (const button of questionList.querySelectorAll('button')) {
      if (Number(button.dataset.question) === state.q) button.setAttribute('aria-current', 'true');
      else button.removeAttribute('aria-current');
    }
    const activeButton = questionList.querySelector('[aria-current="true"]');
    if (activeButton && questionList.scrollHeight > questionList.clientHeight) {
      const buttonBounds = activeButton.getBoundingClientRect();
      const listBounds = questionList.getBoundingClientRect();
      if (buttonBounds.top < listBounds.top || buttonBounds.bottom > listBounds.bottom) {
        questionList.scrollTop += buttonBounds.top - listBounds.top - 3;
      }
    }
    status.textContent = `共 ${matched.length} 題`;

    // Keep disclosures open when a filter change leaves the same question and neighbors in place.
    const signature = current ? [current, matched[index - 1], matched[index + 1]].map(item => item?.number ?? '').join(',') : '';
    if (signature !== previousSelection) {
      if (current) {
        result.innerHTML = questionMarkup(current, data, matched[index - 1], matched[index + 1]);
        result.querySelector('#current-question').dataset.question = signature;
      } else {
        result.innerHTML = '<div class="social-question"><p>沒有符合條件的題目。</p><button type="button" class="study-button social-clear" data-clear>清除篩選</button></div>';
      }
    }
    if (focusQuestion) result.querySelector('#current-question')?.focus();
  }

  function readURL() {
    const params = new URLSearchParams(location.search);
    const subject = params.get('subject');
    state = {
      subject: subjects.has(subject) ? subject : '',
      unit: params.get('unit') ?? '',
      keyword: params.get('keyword') ?? '',
      q: Number(params.get('q')) || 0,
    };
    searchInput.value = state.keyword;
    render();
  }

  subjectChoices.innerHTML = [...subjects].map(([id, label]) =>
    `<button type="button" class="study-button" data-subject="${id}">${label}<span>${counts.get(id)} 題</span></button>`).join('');
  sourceLinks.innerHTML = Object.entries(sourceLabels).map(([key, label]) =>
    `<li>${externalLink(data.sources[key], label)}</li>`).join('');

  subjectChoices.addEventListener('click', event => {
    const button = event.target.closest('button[data-subject]');
    if (!button || state.subject === button.dataset.subject) return;
    state.subject = button.dataset.subject;
    state.unit = '';
    render('pushState');
  });
  unitFilter.addEventListener('change', () => {
    state.unit = unitFilter.value;
    render('pushState');
  });
  searchInput.addEventListener('input', () => {
    state.keyword = searchInput.value;
    render('replaceState');
  });
  questionList.addEventListener('click', event => {
    const button = event.target.closest('button[data-question]');
    if (!button) return;
    state.q = Number(button.dataset.question);
    render('pushState', true);
  });
  result.addEventListener('click', event => {
    const jump = event.target.closest('button[data-jump]');
    if (jump) {
      state.q = Number(jump.dataset.jump);
      render('pushState', true);
      return;
    }
    if (event.target.closest('button[data-clear]')) {
      state = { subject: '', unit: '', keyword: '', q: 0 };
      searchInput.value = '';
      render('pushState');
      searchInput.focus();
    }
  });

  window.addEventListener('popstate', readURL);
  searchInput.disabled = false;
  unitFilter.disabled = false;
  readURL();
}

try {
  const response = await fetch(new URL('./data.json', import.meta.url));
  if (!response.ok) throw new Error(`試題資料 ${response.status}`);
  setup(await response.json());
} catch (error) {
  console.error(error);
  status.textContent = '無法載入試題。';
  result.innerHTML = '<div class="social-question"><p>請重新整理頁面，或<a href="./115-social-booklet.pdf">查看社會科原試題本</a>。</p></div>';
}
