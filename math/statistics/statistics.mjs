import { gradeNames, gradeForUnit, rateBands } from '../classification.mjs';

const find = selector => document.querySelector(selector);
const status = find('#math-stat-status');
const content = find('#math-stat-content');
const gradeSelect = find('#stat-grade');
const yearSelect = find('#stat-year');
const bands = Object.keys(rateBands);
const missing = '—';
const markupEscape = value => String(value).replace(/[&<>"']/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[character]));
const percentage = value => Number.isFinite(value) ? `${value.toFixed(2)}%` : missing;
const mean = items => items.length ? items.reduce((sum, item) => sum + item.ratePct, 0) / items.length : null;
const withRate = items => items.filter(item => item.kind === 'choice' && Number.isFinite(item.ratePct));
const demandTypes = {
  calculation: ['直接計算', '使用已知數值、算式或關係，依運算法則或公式求結果。'],
  modeling: ['情境列式', '把題目情境中的數量關係或限制轉成算式、方程式、不等式或函數。'],
  representation: ['讀圖轉換', '從圖表、數線、坐標或視圖取得作答資訊，或在不同表徵間轉換。'],
  reasoning: ['推理證明', '由條件與數學性質推導、檢驗結論，或判斷構造是否成立。'],
};
const preparationExamples = {
  calculation: '115-1',
  modeling: '115-23',
  reasoning: '115-21',
};

function searchLink(values, label, className = 'math-stat-row-link') {
  const params = new URLSearchParams(values);
  return `<a class="${className}" href="../?${markupEscape(params)}${values.q ? '#math-current' : ''}">${label}</a>`;
}

function rankUnits(units, questions) {
  return units.map(unit => ({unit, items: questions.filter(item => item.unit === unit.id)}))
    .sort((first, second) => second.items.length - first.items.length);
}

function preparationLink(item, label, detail, filters = {}) {
  const q = `${item.year}-${item.kind === 'written' ? '非選' : ''}${item.number}`;
  const text = `<span>${markupEscape(label)}</span>${detail ? `<small>${markupEscape(detail)}</small>` : ''}`;
  return `<li>${searchLink({ ...filters, q }, text, 'math-prep-link')}</li>`;
}

function showPreparation(units, questions) {
  find('#prep-units').innerHTML = rankUnits(units, questions).filter(({items}) => items.length)
    .slice(0, 4).map(({unit, items}) => {
      const first = withRate(items).find(item => rateBands.easy(item.ratePct)) ?? items[0];
      return preparationLink(first, unit.name, `${items.length} 題`, { year: 'all', unit: unit.id });
    }).join('');
  const written = questions.filter(item => item.kind === 'written')
    .sort((first, second) => second.year - first.year || first.number - second.number);
  find('#prep-written').innerHTML = written.filter(item => item.year === written[0].year)
    .map(item => preparationLink(item, `${item.year} 年非選第 ${item.number} 題`, '', { kind: 'written' })).join('');
}

function rateBar(value) {
  return `<div class="math-stat-rate">
    <span class="math-stat-track" aria-hidden="true"><span style="width:${value}%"></span></span>
    <span>${percentage(value)}</span>
  </div>`;
}

function drawPassChart(canvas, points, byQuestion) {
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  if (!width || !height || !points.length) return;
  const ratio = window.devicePixelRatio || 1;
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  const context = canvas.getContext('2d');
  const styles = getComputedStyle(canvas);
  const ink = styles.getPropertyValue('--green').trim() || styles.color;
  const minimum = byQuestion ? 0 : Math.max(0, Math.floor(Math.min(...points.map(point => point.value)) / 10) * 10 - 10);
  const maximum = byQuestion ? 100 : Math.min(100, Math.ceil(Math.max(...points.map(point => point.value)) / 10) * 10 + 10);
  const step = byQuestion ? 20 : 10;
  const left = 43, right = width - 32, top = 25, bottom = height - 36;
  const x = index => points.length === 1 ? (left + right) / 2 : left + index / (points.length - 1) * (right - left);
  const y = value => bottom - (value - minimum) / (maximum - minimum) * (bottom - top);

  context.scale(ratio, ratio);
  context.font = '12px system-ui, sans-serif';
  context.textAlign = 'right';
  context.textBaseline = 'middle';
  context.fillStyle = styles.getPropertyValue('--muted').trim();
  context.strokeStyle = styles.getPropertyValue('--line').trim();
  for (let rate = minimum; rate <= maximum; rate += step) {
    context.beginPath();
    context.moveTo(left, y(rate));
    context.lineTo(right, y(rate));
    context.stroke();
    context.fillText(`${rate}%`, left - 7, y(rate));
  }

  context.strokeStyle = ink;
  context.lineWidth = 2.2;
  context.lineJoin = 'round';
  context.beginPath();
  points.forEach(({value}, index) => {
    if (!index) context.moveTo(x(index), y(value));
    else context.lineTo(x(index), y(value));
  });
  context.stroke();
  context.textAlign = 'center';
  points.forEach(({label, value}, index) => {
    context.fillStyle = styles.getPropertyValue('--muted').trim();
    context.font = '12px system-ui, sans-serif';
    context.fillText(label, x(index), bottom + 16);
    context.fillStyle = ink;
    context.beginPath();
    context.arc(x(index), y(value), 3.2, 0, 2 * Math.PI);
    context.fill();
    context.font = '600 12px system-ui, sans-serif';
    context.lineWidth = 3.1;
    context.strokeStyle = styles.getPropertyValue('--white').trim();
    context.strokeText(percentage(value), x(index), y(value) - 11);
    context.fillText(percentage(value), x(index), y(value) - 11);
  });
}

function setupPassRates(years, choicesByYear, choices) {
  const select = find('#pass-year');
  const canvas = find('#pass-chart');
  const chartScroll = find('#pass-chart-scroll');
  const chartHint = find('#pass-scroll-hint');
  let points = [];
  let byQuestion = false;
  [...years].reverse().forEach(year => select.add(new Option(`${year} 年`, year)));

  function renderChart() {
    drawPassChart(canvas, points, byQuestion);
    chartHint.hidden = chartScroll.scrollWidth <= chartScroll.clientWidth;
  }

  function render() {
    const requested = Number(new URLSearchParams(location.search).get('passYear'));
    const year = years.includes(requested) ? requested : null;
    byQuestion = year !== null;
    select.value = year ?? 'all';
    const scope = byQuestion ? choicesByYear.get(year) : choices;
    find('#pass-overall-label').textContent = `${byQuestion ? `${year} 年` : '全部'} ${scope.length} 道選擇題平均`;
    find('#pass-overall').textContent = percentage(mean(scope));
    find('#pass-chart-title').textContent = byQuestion ? `${year} 年選擇題逐題通過率` : '各年度選擇題平均通過率';
    points = byQuestion
      ? scope.map(item => ({label: String(item.number), value: item.ratePct}))
      : years.map(value => ({label: `${value} 年`, value: mean(choicesByYear.get(value))}));
    canvas.style.minWidth = `${points.length * 49 + 38}px`;
    chartScroll.scrollLeft = 0;

    find('#pass-table thead').innerHTML = byQuestion
      ? '<tr><th scope="col">題號</th><th scope="col">考題</th><th scope="col" class="number">通過率</th></tr>'
      : '<tr><th scope="col">年度</th><th scope="col" class="number">選擇題數</th><th scope="col" class="number">平均通過率</th></tr>';
    find('#pass-table tbody').innerHTML = byQuestion ? scope.map(item => `<tr>
      <th scope="row">${item.number}</th>
      <td>${searchLink({year, q: `${year}-${item.number}`}, markupEscape(item.title ?? `第 ${item.number} 題`))}</td>
      <td class="number">${percentage(item.ratePct)}</td>
    </tr>`).join('') : years.map(value => {
      const items = choicesByYear.get(value);
      return `<tr>
        <th scope="row">${searchLink({year: value, kind: 'choice'}, `${value} 年`)}</th>
        <td class="number">${items.length}</td>
        <td class="number">${rateBar(mean(items))}</td>
      </tr>`;
    }).join('');
    renderChart();
  }

  select.addEventListener('change', () => {
    const url = new URL(location.href);
    if (select.value === 'all') url.searchParams.delete('passYear');
    else url.searchParams.set('passYear', select.value);
    history.pushState(null, '', url);
    render();
  });
  window.addEventListener('popstate', render);
  new ResizeObserver(renderChart).observe(canvas);
  render();
}

function writeUnitTable(units, questions, grade, year) {
  const shownUnits = grade === 'all' ? units : units.filter(unit => gradeForUnit(unit) === grade);
  const shownIds = new Set(shownUnits.map(unit => unit.id));
  const filtered = questions.filter(item => shownIds.has(item.unit) && (year === 'all' || item.year === Number(year)));
  const rankedUnits = rankUnits(shownUnits, filtered);
  find('#unit-summary').textContent = `${shownUnits.length} 個單元，共 ${filtered.length} 題`;
  find('#units-table tbody').innerHTML = rankedUnits.map(({unit, items}) => {
    const unitGrade = gradeForUnit(unit);
    const unitChoices = items.filter(item => item.kind === 'choice');
    const label = markupEscape(unit.name);
    const unitLink = items.length ? searchLink({year, grade: unitGrade, unit: unit.id}, label) : label;
    return `<tr>
      <th scope="row">${unitLink}<span class="grade-label">${markupEscape(gradeNames[unitGrade] ?? '')}</span></th>
      <td class="number">${items.length}</td>
      <td class="number">${unitChoices.length}</td>
      <td class="number">${percentage(mean(withRate(unitChoices)))}</td>
    </tr>`;
  }).join('');
}

function difficultyRow(year, choices) {
  const groups = bands.map(band => {
    const count = choices.filter(item => rateBands[band](item.ratePct)).length;
    const proportion = choices.length ? 100 * count / choices.length : 0;
    return {band, count, proportion};
  });
  const cells = groups.map(({band, count, proportion}) => {
    const label = `<strong>${count} 題</strong><span>${percentage(proportion)}</span>`;
    const element = count
      ? searchLink({year, kind: 'choice', rate: band}, label, 'math-stat-band')
      : `<span class="math-stat-band">${label}</span>`;
    return `<td class="number">${element}</td>`;
  }).join('');
  const track = groups.map(({band, proportion}) =>
    `<span class="${band}" style="width:${proportion}%"></span>`).join('');
  return `<tr>
    <th scope="row">${year === 'all' ? '全期' : `${year} 年`}</th>
    ${cells}<td class="difficulty-bar-cell"><div class="math-stat-track" aria-hidden="true">${track}</div></td>
  </tr>`;
}

function showWritten(questions) {
  const items = questions.filter(item => item.kind === 'written')
    .sort((first, second) => first.year - second.year || first.number - second.number);
  find('#written-table tbody').innerHTML = items.map(item => {
    const label = `${item.year} 年非選 ${item.number}`;
    const scores = item.distribution ?? [null, null, null, null];
    return `<tr>
      <th scope="row">${searchLink({year: item.year, q: `${item.year}-非選${item.number}`}, label)}</th>
      <td class="number">${Number.isFinite(item.mean) ? item.mean.toFixed(4) : missing}</td>
      ${scores.map(score => `<td class="number">${percentage(score)}</td>`).join('')}
    </tr>`;
  }).join('');
}

function setupUnitFilters(years, units, questions) {
  Object.entries(gradeNames).forEach(([grade, label]) => gradeSelect.add(new Option(label, grade)));
  [...years].reverse().forEach(year => yearSelect.add(new Option(`${year} 年`, year)));

  function readFilters() {
    const params = new URLSearchParams(location.search);
    const grade = params.get('grade');
    const year = Number(params.get('year'));
    gradeSelect.value = Object.hasOwn(gradeNames, grade) ? grade : 'all';
    yearSelect.value = years.includes(year) ? String(year) : 'all';
    writeUnitTable(units, questions, gradeSelect.value, yearSelect.value);
  }

  function updateFilters() {
    const url = new URL(location.href);
    for (const [key, field] of [['grade', gradeSelect], ['year', yearSelect]]) {
      if (field.value === 'all') url.searchParams.delete(key);
      else url.searchParams.set(key, field.value);
    }
    history.pushState(null, '', url);
    readFilters();
  }

  gradeSelect.addEventListener('change', updateFilters);
  yearSelect.addEventListener('change', updateFilters);
  window.addEventListener('popstate', readFilters);
  readFilters();
}

function setupDemandFilters(years, units, questions, demands) {
  const yearField = find('#demand-year');
  const gradeField = find('#demand-grade');
  const unitField = find('#demand-unit');
  const summary = find('#demand-summary tbody');
  const detail = find('#demand-questions');
  const unitById = new Map(units.map(unit => [unit.id, unit]));
  const tagged = questions.map(question => {
    const record = demands[`${question.year}-${question.number}`];
    if (!Array.isArray(record) || !Object.hasOwn(demandTypes, record[0]) || !record[1]) {
      throw new Error(`解題要求缺少 ${question.year}-${question.number}`);
    }
    const [type, note] = record;
    return { ...question, type, note, grade: gradeForUnit(unitById.get(question.unit)) };
  }).sort((a, b) => b.year - a.year || a.number - b.number);
  find('#prep-demands').innerHTML = Object.entries(preparationExamples).map(([type, reference]) => {
    const items = tagged.filter(item => item.type === type);
    const sample = items.find(item => `${item.year}-${item.number}` === reference) ?? items[0];
    if (!sample) return '';
    const [label] = demandTypes[type];
    return preparationLink(sample, `${label}｜${sample.year} 年第 ${sample.number} 題`, `歷屆平均 ${percentage(mean(items))}`);
  }).join('');
  const filters = [['demandYear', yearField], ['demandGrade', gradeField], ['demandUnit', unitField]];
  [...years].reverse().forEach(year => yearField.add(new Option(`${year} 年`, year)));
  Object.entries(gradeNames).forEach(([grade, label]) => gradeField.add(new Option(label, grade)));

  function render() {
    const params = new URLSearchParams(location.search);
    const grade = params.get('demandGrade');
    const year = Number(params.get('demandYear'));
    const unitId = params.get('demandUnit');
    const selection = params.get('demandType');
    yearField.value = years.includes(year) ? String(year) : 'all';
    gradeField.value = Object.hasOwn(gradeNames, grade) ? grade : 'all';
    const availableUnits = gradeField.value === 'all' ? units : units.filter(unit => gradeForUnit(unit) === grade);
    unitField.replaceChildren(new Option('所有單元', 'all'), ...availableUnits.map(unit => new Option(unit.name, unit.id)));
    unitField.value = availableUnits.some(unit => String(unit.id) === unitId) ? unitId : 'all';

    const matches = tagged.filter(item =>
      (yearField.value === 'all' || item.year === year)
      && (gradeField.value === 'all' || item.grade === grade)
      && (unitField.value === 'all' || String(item.unit) === unitId));
    const selected = matches.filter(item => item.type === selection);
    summary.innerHTML = Object.entries(demandTypes).map(([type, [label]]) => {
      const items = matches.filter(item => item.type === type);
      const active = selection === type && items.length > 0;
      return `<tr>
        <th scope="row">${items.length ? `<button type="button" class="math-demand-toggle" data-demand="${type}" aria-expanded="${active}" aria-controls="demand-questions"><span aria-hidden="true">${active ? '▾' : '▸'}</span>${label}</button>` : label}</th>
        <td class="number">${items.length}</td>
        <td class="number">${items.length ? rateBar(mean(items)) : missing}</td>
      </tr>`;
    }).join('');
    find('#demand-status').textContent = matches.length
      ? `符合篩選的選擇題共 ${matches.length} 題。`
      : '這組篩選條件沒有選擇題。';
    detail.hidden = !selected.length;
    if (!selected.length) return;

    const [label, definition] = demandTypes[selection];
    find('#demand-questions-title').textContent = `${label}｜${selected.length} 題`;
    find('#demand-definition').textContent = definition;
    find('#demand-table tbody').innerHTML = selected.map(item => {
      const title = `${item.year} 年第 ${item.number} 題　${markupEscape(item.title)}`;
      return `<tr>
        <td>${searchLink({ q: `${item.year}-${item.number}` }, title)}
          <span class="math-demand-note">${markupEscape(item.note)}</span></td>
        <td class="number">${percentage(item.ratePct)}</td>
      </tr>`;
    }).join('');
  }

  for (const [key, field] of filters) {
    field.addEventListener('change', () => {
      const url = new URL(location.href);
      if (field.value === 'all') url.searchParams.delete(key);
      else url.searchParams.set(key, field.value);
      const currentUnit = unitById.get(Number(unitField.value));
      if (currentUnit && gradeField.value !== 'all' && gradeField.value !== gradeForUnit(currentUnit)) {
        url.searchParams.delete('demandUnit');
      }
      history.pushState(null, '', url);
      render();
    });
  }
  summary.addEventListener('click', event => {
    const button = event.target.closest('[data-demand]');
    if (!button) return;
    const type = button.dataset.demand;
    const url = new URL(location.href);
    if (button.getAttribute('aria-expanded') === 'true') url.searchParams.delete('demandType');
    else url.searchParams.set('demandType', type);
    history.replaceState(null, '', url);
    render();
    summary.querySelector(`[data-demand="${type}"]`)?.focus({ preventScroll: true });
  });
  window.addEventListener('popstate', render);
  find('#demand-content').hidden = false;
  render();
}

async function initialize() {
  const [response, demandResponse] = await Promise.all([
    fetch('../data.json'),
    fetch('./demand-data.json').catch(() => null),
  ]);
  if (!response.ok) throw new Error('無法取得會考數學資料');
  const {units, questions, years: sources} = await response.json();
  const years = Object.keys(sources).map(Number).sort((first, second) => first - second);
  const choices = withRate(questions).sort((first, second) => first.year - second.year || first.number - second.number);
  const choicesByYear = new Map(years.map(year => [year, choices.filter(item => item.year === year)]));
  find('#math-stat-range').textContent = `${years[0]}–${years.at(-1)} 年國中教育會考數學科`;
  showPreparation(units, questions);
  setupPassRates(years, choicesByYear, choices);
  setupUnitFilters(years, units, questions);
  try {
    if (!demandResponse?.ok) throw new Error('無法讀取解題要求資料');
    setupDemandFilters(years, units, choices, await demandResponse.json());
  } catch (error) {
    console.error(error);
    find('#demand-status').textContent = '暫時無法讀取解題要求統計。';
  }
  find('#difficulty-table tbody').innerHTML = years.map(year => difficultyRow(year, choicesByYear.get(year))).join('');
  find('#difficulty-table tfoot').innerHTML = difficultyRow('all', choices);
  showWritten(questions);
  content.hidden = false;
  status.hidden = true;
  const anchor = document.getElementById(location.hash.slice(1));
  if (anchor) anchor.scrollIntoView();
}

initialize().catch(error => {
  console.error(error);
  status.textContent = '暫時無法讀取統計資料，請重新整理頁面。';
});
