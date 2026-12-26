import { normalizeStudySearch } from '../study-search.mjs';
import { gradeNames, gradeForUnit, rateBands } from './classification.mjs';

const dom = {
  year: document.querySelector('#math-year'),
  grade: document.querySelector('#math-grade'),
  kind: document.querySelector('#math-kind'),
  rate: document.querySelector('#math-rate'),
  search: document.querySelector('#math-search'),
  form: document.querySelector('#math-search-form'),
  submit: document.querySelector('#math-search-submit'),
  unitPanel: document.querySelector('#math-unit-panel'),
  unitToggle: document.querySelector('#math-unit-toggle'),
  unitClose: document.querySelector('#math-unit-close'),
  unitSelection: document.querySelector('#math-unit-selection'),
  units: document.querySelector('#math-units'),
  status: document.querySelector('#math-status'),
  reset: document.querySelector('#math-reset'),
  result: document.querySelector('#math-result'),
};
const escapeCodes = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const bookLevels = ['七上', '七下', '八上', '八下', '九上', '九下'];
const labels = { choice: '選擇題', written: '非選擇題' };
const kindFilters = { choice: labels.choice, single: '單題', group: '題組', written: labels.written };
const defaultYear = 'all';
const media = matchMedia('(max-width: 53rem)');

function escape(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => escapeCodes[char]);
}

function externalLink(url, label) {
  return `<a href="${escape(url)}" target="_blank" rel="noopener">${escape(label)}</a>`;
}

function questionKey(question) {
  return `${question.year}-${question.kind === 'written' ? '非選' : ''}${question.number}`;
}

function questionReference(value) {
  const query = normalizeStudySearch(value);
  const match = query.match(/^(?:(\d{3})(?:年|[-\/])?)?(?:(非選(?:擇題)?)(?:[-\/]?)?)?(?:第)?(\d{1,2})題?$/);
  if (!match) return;
  return { year: match[1], kind: match[2] ? 'written' : 'choice', number: Number(match[3]) };
}

function matchQuestion(question, reference) {
  return question.number === reference.number
    && question.kind === reference.kind
    && (!reference.year || Number(reference.year) === question.year);
}

function questionLabel(question) {
  return `${question.year} 年 ${question.kind === 'written' ? '非選第' : '第'} ${question.number} 題`;
}

function metric(question) {
  if (Number.isFinite(question.ratePct)) {
    return `全體通過率 <strong>${question.ratePct}%</strong>`;
  }
  if (Number.isFinite(question.mean)) {
    return `全體平均得分 <strong>${question.mean}</strong>`;
  }
  return '';
}

function li(label, value) {
  return `<div><dt>${label}</dt><dd>${escape(value)}</dd></div>`;
}

function scoreMarkup(question) {
  if (question.distribution?.length !== 4) return '';
  return `<dl class="math-scores">${question.distribution.map((percent, grade) =>
    `<div><dt>${grade} 級分</dt><dd>${escape(percent)}%</dd></div>`).join('')}</dl>`;
}

function originalMarkup(question, source) {
  const pdf = source.booklet || source.archive;
  const sharedImages = question.sharedImages ?? [];
  const images = [...sharedImages, ...(question.images ?? [])];
  if (!images.length) {
    const url = question.pdfPage ? `${pdf}#page=${question.pdfPage}` : pdf;
    return `<p>${externalLink(url, '查看官方原試題本')}</p>`;
  }
  return images.map((entry, index) => {
    const { file, width, height, pdfPage, label } = entry;
    const imageSrc = `./${file}`;
    const caption = label || `${questionLabel(question)}原題${index > sharedImages.length ? '（續）' : ''}`;
    const pageLink = pdfPage ? `${pdf}#page=${pdfPage}` : pdf;
    return `<figure${index < sharedImages.length ? ' class="math-group-material"' : ''}>
      <figcaption class="math-original-links">
        <span>${escape(caption)}</span>
        ${externalLink(imageSrc, '放大原圖')}
        ${externalLink(pageLink, pdfPage ? `試題本 PDF 第 ${pdfPage} 頁` : '查看官方原試題本')}
      </figcaption>
      <a href="${escape(imageSrc)}" target="_blank" rel="noopener" aria-label="${escape(`放大${caption}`)}">
        <img src="${escape(imageSrc)}" width="${width}" height="${height}" alt="${escape(caption)}" decoding="async">
      </a>
    </figure>`;
  }).join('');
}

function analysisMarkup(question, source) {
  const assessment = question.analysis || source.analysis;
  const rows = [
    question.goal ? li(question.goalLabel || '評量目標', question.goal) : '',
    question.codes?.length ? li(question.codeLabel || '學習內容', question.codes.join('、')) : '',
    question.performance?.length ? li('學習表現', question.performance.join('、')) : '',
  ].join('');
  const link = assessment?.url
    ? externalLink(`${assessment.url}${question.analysisPage ? `#page=${question.analysisPage}` : ''}`, assessment.label || '逐題試題分析原檔')
    : '';
  const locator = question.analysisPage
    ? `（PDF 第 ${question.analysisPage} 頁）`
    : question.sourceTable ? `（表 ${question.sourceTable}）` : '';
  return `<section class="math-analysis" aria-labelledby="math-analysis-heading">
    <h3 id="math-analysis-heading">${escape(question.goalSourceLabel || '心測中心試題分析')}</h3>
    ${rows ? `<dl>${rows}</dl>` : '<p class="study-source">目前可核對的公開資料未列本題的評量目標與課綱編碼。</p>'}
    ${question.analysisNote ? `<p class="study-source">${escape(question.analysisNote)}</p>` : ''}
    ${link ? `<p class="study-source">${link}${locator}</p>` : ''}
  </section>`;
}

function answerMarkup(question, source) {
  if (question.kind === 'written') {
    const sample = source.samples?.[question.number];
    return `<details>
      <summary>評分規準與作答示例</summary>
      <div class="math-panel">
        ${scoreMarkup(question)}
        ${source.scoring ? `<p>${externalLink(source.scoring, '心測中心計分說明')}</p>` : ''}
        ${sample ? `<p>${externalLink(sample, `第 ${question.number} 題｜公開作答示例`)}</p>` : ''}
      </div>
    </details>`;
  }
  return `<details>
    <summary>官方答案</summary>
    <div class="math-panel">
      <p><strong>${question.answer ? `官方答案 ${escape(question.answer)}` : '本題答案待核對'}</strong></p>
      <p class="math-source-links study-source">
        ${source.answerKey ? externalLink(source.answerKey, '心測中心正式答案') : ''}
        ${source.passRates ? externalLink(source.passRates, '各題通過率原檔') : ''}
      </p>
    </div>
  </details>`;
}

function solutionMarkup(question, source) {
  if (!question.solution) return '';
  const { steps, result, alternate } = question.solution;
  const answer = question.answer ? `答案 ${escape(question.answer)}` : '答案';
  const stepList = items => `<ol class="math-solution-steps">${items.map(step => `<li>${escape(step)}</li>`).join('')}</ol>`;
  return `<details class="math-solution">
    <summary>詳解</summary>
    <div class="math-panel">
      ${stepList(steps)}
      <p><strong>${answer}</strong>　${escape(result)}</p>
      ${alternate?.length ? `<h3>另一種解法</h3>${stepList(alternate)}` : ''}
      ${source.solutionSources?.length ? `<p class="study-source">參考資料　${source.solutionSources.map(escape).join('、')}</p>` : ''}
    </div>
  </details>`;
}

function distractorMarkup(question, source) {
  const options = Object.entries(question.distractors ?? {});
  if (!options.length) return '';
  const reported = options.filter(([, option]) => Number.isFinite(option.ratePct));
  const highest = Math.max(...reported.map(([, option]) => option.ratePct));
  const sampleSize = question.responseSampleSize ?? source.responseSampleSize;
  const reportUrl = source.analysis?.url;
  const assessment = reportUrl && question.analysisPage ? `${reportUrl}#page=${question.analysisPage}` : reportUrl;
  const sourceNote = assessment ? externalLink(assessment, '心測中心全國選答率原表')
    : sampleSize ? `心測中心《${question.year} 年數學科試題分析》（網站編製者提供）` : '';
  const items = options.map(([letter, { concept, explanation, work, check, ratePct }]) => {
    const strongest = ratePct === highest;
    return `<li${strongest ? ' class="is-strongest"' : ''}>
      <div class="math-distractor-heading">
        <h3>選項 ${escape(letter)}</h3>
        ${strongest ? '<span class="math-distractor-badge">最強誘答</span>' : ''}
        ${Number.isFinite(ratePct) ? `<strong class="math-distractor-rate">${ratePct.toFixed(2)}%</strong>` : ''}
      </div>
      <p><strong>知識點</strong>　${escape(concept)}</p>
      ${explanation ? `<p><strong>可能錯誤步驟</strong>　${escape(explanation)}</p>` : '<p class="study-source">目前無法由題面判定可能的錯誤步驟。</p>'}
      ${work ? `<p class="math-distractor-work"><strong>算式</strong>　${escape(work)}</p>` : ''}
      ${check ? `<p><strong>檢核</strong>　${escape(check)}</p>` : ''}
    </li>`;
  }).join('');
  return `<details class="math-distractors">
    <summary>錯答設計</summary>
    <div class="math-panel">
      <p class="study-source">${sampleSize ? `全國選答率以 ${sampleSize.toLocaleString('zh-TW')} 份有效作答計算。` : '本年度未查得各選項的全國選答率。'}各選項所列錯法為依題意重現的可能步驟。</p>
      <ul class="math-distractor-list">${items}</ul>
      ${sourceNote ? `<p class="study-source">${sourceNote}</p>` : ''}
    </div>
  </details>`;
}

function questionMarkup(question, unit, source, previous, next) {
  const title = question.title ? `　${escape(question.title)}` : '';
  const subtype = question.group
    ? `<span class="math-tag math-tag--group">題組｜第 ${question.group.join('～')} 題</span>`
    : question.kind === 'choice' ? '<span class="math-tag">單題</span>' : '';
  const button = (label, item) => `<button class="study-button" type="button"${item ? ` data-question="${questionKey(item)}"` : ' disabled'}>${label}</button>`;
  return `<article class="math-card" aria-labelledby="math-current">
    <div class="math-card-heading">
      <div class="math-tags"><span class="math-tag">${labels[question.kind]}</span>
        ${subtype}
        ${unit ? `<span class="math-tag">${gradeNames[gradeForUnit(unit)]}</span>` : ''}
        ${unit ? `<span class="math-tag">${escape(unit.name)}</span>` : ''}
      </div>
      <p class="math-stat">${metric(question)}</p>
    </div>
    <h2 id="math-current" tabindex="-1">${questionLabel(question)}${title}</h2>
    ${question.knowledge?.length ? `<p class="math-knowledge"><strong>知識點</strong>　${escape(question.knowledge.join('、'))}</p>` : ''}
    <section class="math-original" aria-labelledby="math-original-heading">
      <h3 id="math-original-heading">原題</h3>
      ${originalMarkup(question, source)}
    </section>
    ${answerMarkup(question, source)}
    ${solutionMarkup(question, source)}
    ${analysisMarkup(question, source)}
    ${distractorMarkup(question, source)}
    <nav class="math-card-nav" aria-label="上一題或下一題">
      ${button('← 上一題', previous)}${button('下一題 →', next)}
    </nav>
  </article>`;
}

function setup(data) {
  const years = Object.keys(data.years).sort((a, b) => Number(b) - Number(a));
  const units = new Map(data.units.map(unit => [unit.id, unit]));
  const questions = new Map(data.questions.map(question => [questionKey(question), question]));
  const entries = [...questions.values()].map(question => ({
    question,
    searchText: normalizeStudySearch([
      question.title, question.goal, ...(question.knowledge ?? []),
      ...(question.codes ?? []), ...(question.performance ?? []),
      units.get(question.unit)?.name,
      ...(units.get(question.unit)?.aliases ?? []),
    ].join(' ')),
  }));
  let state;
  let priorCard = '';

  const filters = Object.entries({
    grade: [['', '全部年級'], ...Object.entries(gradeNames)],
    year: [['all', '所有年度'], ...years.map(year => [year, `${year} 年`])],
    kind: [['', '全部題型'], ...Object.entries(kindFilters)],
    rate: [['', '不限'], ['easy', '較易 ≥70%'], ['medium', '中等 50%–<70%'], ['hard', '較難 <50%']],
  }).map(([key, options]) => {
    const menu = dom[key];
    const list = menu.querySelector('.math-filter-options');
    list.innerHTML = options.map(([value, label]) =>
      `<button type="button" value="${escape(value)}">${escape(label)}</button>`).join('');
    return {
      key, menu, summary: menu.querySelector('summary'), value: menu.querySelector('.math-filter-value'),
      labels: new Map(options), buttons: list.querySelectorAll('button'),
    };
  });
  const unitButton = (id, name) => `<button type="button" class="math-unit" data-unit="${id}" aria-label="${escape(name)}" aria-describedby="math-unit-count-${id}"><span>${escape(name)}</span><span class="math-unit-count" id="math-unit-count-${id}"></span></button>`;
  const books = bookLevels.map((level, index) => ({level, book: index + 1}));
  dom.units.innerHTML = unitButton(0, '全部單元') +
    Object.entries(gradeNames).map(([grade, label]) => `<section class="math-unit-grade" data-grade="${grade}" aria-labelledby="math-grade-heading-${grade}">
      <h3 id="math-grade-heading-${grade}">${label}</h3>
      ${books.filter(book => gradeForUnit(book) === grade).map(({book, level}) => `<section class="math-unit-book" aria-labelledby="math-book-heading-${book}">
        <h4 id="math-book-heading-${book}">第 ${book} 冊 <span>${level}</span></h4>
        ${data.units.filter(unit => unit.book === book).map(({id, name}) => unitButton(id, name)).join('')}
      </section>`).join('')}
    </section>`).join('');
  const unitButtons = dom.units.querySelectorAll('[data-unit]');

  function writeURL(mode) {
    if (!mode) return;
    const url = new URL(location.href);
    for (const [key, value] of Object.entries(state)) {
      if (!value || (key === 'year' && value === defaultYear && !state.q)) url.searchParams.delete(key);
      else url.searchParams.set(key, value);
    }
    if (url.href !== location.href) history[mode](null, '', url);
  }

  function render(mode, focusQuestion = false) {
    if (state.kind === 'written') state.rate = '';
    if (state.grade && state.unit && state.grade !== gradeForUnit(units.get(state.unit))) {
      state.unit = 0;
      mode = mode || 'replaceState';
    }
    for (const filter of filters) {
      const value = state[filter.key];
      filter.value.textContent = filter.labels.get(value);
      for (const button of filter.buttons) button.setAttribute('aria-pressed', String(button.value === value));
    }
    dom.rate.querySelector('summary').setAttribute('aria-disabled', String(state.kind === 'written'));
    if (state.kind === 'written') dom.rate.open = false;
    for (const group of dom.units.querySelectorAll('[data-grade]')) {
      group.hidden = Boolean(state.grade && state.grade !== group.dataset.grade);
    }

    const keyword = normalizeStudySearch(state.keyword);
    const ref = questionReference(state.keyword);
    const scoped = entries.filter(({ question, searchText }) => {
      const subtype = question.kind === 'choice' ? (question.group ? 'group' : 'single') : '';
      return (state.year === 'all' || question.year === Number(state.year))
        && (!state.grade || state.grade === gradeForUnit(units.get(question.unit)))
        && (!state.kind || state.kind === question.kind || state.kind === subtype)
        && (!state.rate || (Number.isFinite(question.ratePct) && rateBands[state.rate](question.ratePct)))
        && (!keyword || (ref ? matchQuestion(question, ref) : searchText.includes(keyword)));
    }).map(entry => entry.question);
    const counts = new Map();
    for (const question of scoped) counts.set(question.unit, (counts.get(question.unit) || 0) + 1);
    for (const button of unitButtons) {
      const unit = Number(button.dataset.unit);
      button.setAttribute('aria-pressed', String(unit === state.unit));
      button.querySelector('.math-unit-count').textContent = `${unit ? counts.get(unit) || 0 : scoped.length} 題`;
    }
    const selectedUnit = units.get(state.unit);
    dom.unitSelection.textContent = selectedUnit?.name || '全部單元';
    const matched = selectedUnit ? scoped.filter(item => item.unit === state.unit) : scoped;

    const current = matched.find(question => questionKey(question) === state.q) ?? matched[0];
    const index = matched.indexOf(current);
    state.q = current ? questionKey(current) : '';
    writeURL(mode);

    dom.status.textContent = `共 ${matched.length} 題`;
    dom.reset.hidden = !state.grade && !state.unit && !state.kind && !state.rate && !state.keyword && state.year === defaultYear;

    const cardSignature = current ? [matched[index - 1], current, matched[index + 1]]
      .map(item => item ? questionKey(item) : '').join(',') : `empty:${state.unit}`;
    if (cardSignature !== priorCard) {
      dom.result.innerHTML = current
        ? questionMarkup(current, units.get(current.unit), data.years[current.year], matched[index - 1], matched[index + 1])
        : `<div class="math-card math-empty">
          <p>${selectedUnit ? `「${escape(selectedUnit.name)}」在目前篩選條件下沒有題目。` : '找不到符合條件的題目。'}</p>
          ${selectedUnit ? `<a href="./?year=all&amp;unit=${state.unit}#math-current">查看此單元的歷屆題目</a>` : ''}
        </div>`;
      priorCard = cardSignature;
    }
    if (focusQuestion) (dom.result.querySelector('#math-current') || dom.result).focus();
  }

  function reset() {
    state = {year: defaultYear, grade: '', kind: '', unit: 0, rate: '', keyword: '', q: ''};
  }

  function readURL() {
    reset();
    const params = new URLSearchParams(location.search);
    const q = questionReference(params.get('q'));
    const unit = Number(params.get('unit'));
    const grade = params.get('grade');
    const kind = params.get('kind');
    const rate = params.get('rate');
    const year = params.get('year') || q?.year;
    if (year === 'all' || years.includes(year)) state.year = year;
    if (Object.keys(gradeNames).includes(grade)) state.grade = grade;
    if (units.has(unit)) state.unit = unit;
    if (Object.keys(kindFilters).includes(kind)) state.kind = kind;
    if (Object.keys(rateBands).includes(rate)) state.rate = rate;
    state.keyword = (params.get('keyword') ?? '').slice(0, 120);
    if (q) {
      const reference = state.year === 'all' ? q : { ...q, year: q.year || state.year };
      const item = data.questions.find(question => matchQuestion(question, reference));
      if (item) state.q = questionKey(item);
    }
    dom.search.value = state.keyword;
    render();
    if (location.hash === '#math-current') document.getElementById('math-current')?.focus();
  }

  function closeUnitPanel() {
    if (typeof dom.unitPanel.close === 'function') dom.unitPanel.close();
    else dom.unitPanel.removeAttribute('open');
    dom.unitPanel.removeAttribute('data-drawer-open');
    dom.unitToggle.setAttribute('aria-expanded', 'false');
  }
  function syncUnitPanel() {
    closeUnitPanel();
    if (!media.matches) dom.unitPanel.setAttribute('open', '');
  }
  syncUnitPanel();
  if (typeof media.addEventListener === 'function') media.addEventListener('change', syncUnitPanel);
  else media.addListener(syncUnitPanel);
  dom.unitToggle.addEventListener('click', () => {
    if (!media.matches || dom.unitPanel.hasAttribute('open')) return;
    dom.unitPanel.setAttribute('data-drawer-open', '');
    if (typeof dom.unitPanel.showModal === 'function') dom.unitPanel.showModal();
    else dom.unitPanel.setAttribute('open', '');
    dom.unitToggle.setAttribute('aria-expanded', 'true');
    dom.unitClose.focus();
  });
  dom.unitClose.addEventListener('click', () => {
    closeUnitPanel();
    dom.unitToggle.focus();
  });
  dom.unitPanel.addEventListener('close', () => {
    if (!dom.unitPanel.hasAttribute('open') || !media.matches) {
      dom.unitPanel.removeAttribute('data-drawer-open');
      dom.unitToggle.setAttribute('aria-expanded', 'false');
    }
  });
  dom.unitToggle.disabled = false;
  dom.units.addEventListener('click', event => {
    const button = event.target.closest('[data-unit]');
    if (!button) return;
    state.unit = Number(button.dataset.unit);
    if (media.matches) closeUnitPanel();
    render('pushState', media.matches);
  });
  for (const {key, menu, summary, buttons} of filters) {
    summary.addEventListener('click', event => {
      if (summary.getAttribute('aria-disabled') === 'true') event.preventDefault();
    });
    for (const button of buttons) {
      button.addEventListener('click', () => {
        state[key] = button.value;
        menu.open = false;
        render('pushState');
        summary.focus({preventScroll: true});
      });
    }
    menu.addEventListener('keydown', event => {
      if (event.key !== 'Escape' || !menu.open) return;
      event.preventDefault();
      menu.open = false;
      summary.focus();
    });
  }
  document.addEventListener('click', event => {
    for (const {menu} of filters) if (!menu.contains(event.target)) menu.open = false;
  });
  dom.search.disabled = false;
  dom.submit.disabled = false;
  dom.form.addEventListener('submit', event => {
    event.preventDefault();
    const query = dom.search.value.trim();
    const ref = questionReference(query);
    const item = ref && (ref.year || state.year !== 'all') && [...questions.values()].find(question =>
      matchQuestion(question, {...ref, year: ref.year || state.year}));
    if (item) {
      reset();
      state.year = String(item.year);
      state.q = questionKey(item);
      dom.search.value = '';
    } else state.keyword = query;
    render('pushState', true);
  });
  dom.reset.addEventListener('click', () => {
    reset();
    dom.search.value = '';
    render('pushState');
    dom.search.focus();
  });
  function navigateQuestion(event) {
    const button = event.target.closest('[data-question]');
    if (!button) return;
    state.q = button.dataset.question;
    render('pushState', true);
  }
  dom.result.addEventListener('click', navigateQuestion);
  window.addEventListener('popstate', readURL);
  readURL();
}

try {
  const response = await fetch(new URL('./data.json', import.meta.url));
  if (!response.ok) throw new Error(`數學試題資料 ${response.status}`);
  setup(await response.json());
} catch (error) {
  console.error(error);
  dom.status.textContent = '暫時無法載入試題。';
  dom.result.innerHTML = `<p class="math-card">可重新整理，或${externalLink('https://cap.rcpet.edu.tw/examination.html', '查看心測中心官方試題')}。</p>`;
}
