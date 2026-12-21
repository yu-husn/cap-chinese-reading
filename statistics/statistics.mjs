const byId = id => document.getElementById(id);
const page = document.body.dataset.page;
const plot = byId('plot');
const plotTitle = byId('plot-title');
const legend = byId('legend');
const summary = byId('summary');
const table = byId('values');
const palette = [
  '#357368', '#385c8c', '#8e5128', '#775488', '#93445a',
  '#386c84', '#5e6d35', '#6f5042', '#4e5287', '#884b70',
];
const sum = values => values.reduce((total, value) => total + value, 0);
const integer = new Intl.NumberFormat('zh-TW');
const percent = value => value.toFixed(1) + '%';

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function tableRow(cells, { header = false, numeric = [] } = {}) {
  const row = element('tr');
  cells.forEach((value, index) => {
    const cell = element(header || index === 0 ? 'th' : 'td', undefined, numeric.includes(index) ? 'number' : '');
    if (header || index === 0) cell.scope = header ? 'col' : 'row';
    if (value instanceof HTMLElement) cell.append(value);
    else cell.textContent = typeof value === 'number' ? integer.format(value) : value;
    row.append(cell);
  });
  return row;
}

function renderTable(headers, rows, { totals, numeric } = {}) {
  table.tHead.replaceChildren(tableRow(headers, { header: true, numeric }));
  table.tBodies[0].replaceChildren(...rows.map(row => tableRow(row, { numeric })));
  if (totals) table.createTFoot().replaceChildren(tableRow(totals, { numeric }));
  else table.deleteTFoot();
}

function renderBars(years, series, counts) {
  const totals = counts.map(sum);
  const maximum = Math.max(1, ...totals);
  const bars = element('ul', undefined, 'bars');
  for (const [index, values] of counts.entries()) {
    const row = element('li', undefined, 'bar-row');
    const track = element('div', undefined, 'bar-track');
    for (const [position, value] of values.entries()) {
      if (!value) continue;
      const { label, color } = series[position];
      const width = value / maximum * 100;
      const labelValue = width >= 9 ? value : '';
      const bar = element('span', labelValue, 'bar-segment');
      bar.style.flexBasis = width + '%';
      bar.style.backgroundColor = color;
      bar.title = label + '　' + value;
      track.append(bar);
    }
    row.append(element('span', years[index] + ' 年', 'bar-year'), track, element('span', totals[index], 'bar-total'));
    bars.append(row);
  }
  plot.replaceChildren(bars);
  legend.hidden = false;
  legend.replaceChildren(...series.map(({ label, color }) => {
    const item = element('li');
    const swatch = element('span', undefined, 'legend-swatch');
    swatch.style.backgroundColor = color;
    item.append(swatch, element('span', label));
    return item;
  }));
}

function drawLine(points, byQuestion) {
  const width = plot.clientWidth;
  const height = plot.clientHeight;
  if (!width || !height || !points.length) return;
  const pixelRatio = window.devicePixelRatio || 1;
  plot.width = Math.round(width * pixelRatio);
  plot.height = Math.round(height * pixelRatio);
  const context = plot.getContext('2d');
  context.scale(pixelRatio, pixelRatio);
  const left = 42, right = width - 17, top = 18, bottom = height - 35;
  const min = byQuestion ? 0 : Math.min(50, Math.floor(Math.min(...points.map(point => point.rate)) / 10) * 10);
  const max = byQuestion ? 100 : Math.max(80, Math.ceil(Math.max(...points.map(point => point.rate)) / 10) * 10);
  const y = rate => bottom - (rate - min) / (max - min) * (bottom - top);
  const first = points[0].position, last = points.at(-1).position;
  const x = position => first === last ? (left + right) / 2 : left + (position - first) / (last - first) * (right - left);

  context.font = '12px system-ui, sans-serif';
  context.textAlign = 'right';
  context.textBaseline = 'middle';
  context.fillStyle = '#4b6157';
  for (let rate = min; rate <= max; rate += byQuestion ? 20 : 10) {
    context.strokeStyle = '#d7dfd7';
    context.lineWidth = 1;
    context.beginPath();
    context.moveTo(left, y(rate));
    context.lineTo(right, y(rate));
    context.stroke();
    context.fillText(rate + '%', left - 7, y(rate));
  }

  context.strokeStyle = '#23664f';
  context.lineWidth = 2.3;
  context.lineJoin = 'round';
  context.beginPath();
  points.forEach(({ position, rate }, index) => {
    if (index === 0) context.moveTo(x(position), y(rate));
    else context.lineTo(x(position), y(rate));
  });
  context.stroke();
  context.fillStyle = '#23664f';
  for (const point of points) {
    context.beginPath();
    context.arc(x(point.position), y(point.rate), byQuestion ? 2.8 : 4, 0, Math.PI * 2);
    context.fill();
  }

  const step = Math.max(1, Math.ceil((last - first + 1) / Math.max(2, Math.floor((right - left) / (byQuestion ? 28 : 48)))));
  context.fillStyle = '#4b6157';
  context.textAlign = 'center';
  for (let position = first; position < last - Math.floor(step / 2); position += step) {
    context.fillText(position, x(position), bottom + 14);
  }
  context.fillText(last, x(last), bottom + 14);
  context.fillText(byQuestion ? '題號' : '年度', (left + right) / 2, height - 7);
}

function initializePassRates({ years, passRates }) {
  const yearSelect = byId('year');
  const scope = byId('scope');
  yearSelect.append(...years.map(year => new Option(year + ' 年', year)));
  let points;
  let byQuestion;
  function render() {
    byQuestion = yearSelect.value !== 'all';
    const type = scope.options[scope.selectedIndex].textContent;
    const selectRows = year => passRates[year].filter(([, , group]) => scope.value === 'all' || group === scope.value);
    if (byQuestion) {
      const year = yearSelect.value;
      const rows = selectRows(year);
      points = rows.map(([number, rate]) => ({ position: number, rate }));
      plotTitle.textContent = year + ' 年逐題通過率';
      summary.textContent = type + '　' + rows.length + ' 題';
      renderTable(['題號', '考題類型', '通過率', '原題'], rows.map(([number, rate, group]) => {
        const link = element('a', '查看原題');
        link.href = '../#' + new URLSearchParams({ view: 'questions', year, q: year + '/' + number });
        return [number, group === 'reading' ? '閱讀理解' : '語文知識', rate + '%', link];
      }), { numeric: [2] });
    } else {
      const aggregates = years.map(year => {
        const rows = selectRows(year);
        return { year, count: rows.length, rate: sum(rows.map(([, rate]) => rate)) / rows.length };
      });
      points = aggregates.map(({ year, rate }) => ({ position: Number(year), rate }));
      plotTitle.textContent = '各年平均單題通過率';
      summary.textContent = type + '　' + integer.format(sum(aggregates.map(({ count }) => count))) + ' 題';
      renderTable(['年度', '題數', '平均單題通過率'],
        aggregates.map(({ year, count, rate }) => [year + ' 年', count, percent(rate)]), { numeric: [1, 2] });
    }
    plot.setAttribute('aria-label', plotTitle.textContent + '折線圖。數值見下方表格。');
    drawLine(points, byQuestion);
  }
  yearSelect.addEventListener('change', render);
  scope.addEventListener('change', render);
  new ResizeObserver(() => drawLine(points, byQuestion)).observe(plot);
  render();
}

function initializeCounts(data) {
  const isTopic = page === 'article-topics';
  const isExpression = page === 'text-expressions';
  const material = byId('material');
  const topicGroup = byId('topic-group');
  const source = isTopic ? data.topics : isExpression ? data.articles : data.directions;
  if (isTopic) topicGroup.append(...Object.keys(source.groups).map(group => new Option(group, group)));
  const allPositions = source.labels.map((_, index) => index);
  function render() {
    const positions = isTopic ? source.groups[topicGroup.value] ?? allPositions : allPositions;
    const grouped = isTopic ? null : source.groups[material.value];
    const counts = (isTopic ? source.counts : grouped.counts).map(row => positions.map(index => row[index]));
    const totals = isTopic ? counts.map(sum) : grouped.totals;
    if (isExpression) {
      const note = byId('material-note');
      note.hidden = material.value === 'all';
      note.textContent = material.value === 'chart'
        ? '圖表範圍為網站索引中以圖表為主的選文。若要看各年圖表題，請在命題方向頁選「圖表」。'
        : '同一篇兼用白話與文言時，各自依對應的表述計入。';
    }
    const series = positions.map(index => ({ label: source.labels[index], color: palette[index] }));
    const label = isTopic ? topicGroup.selectedOptions[0].textContent : material.selectedOptions[0].textContent;
    const unit = isTopic || isExpression ? '篇' : '題';
    plotTitle.textContent = isTopic ? '各年選文主題篇數' : isExpression ? '各年文章表述篇數' : '各年命題方向題數';
    summary.textContent = label + '　' + integer.format(sum(totals)) + ' ' + unit;
    const incidences = sum(counts.map(sum));
    if (isExpression && incidences !== sum(totals)) {
      summary.textContent += '　｜　' + integer.format(incidences) + ' 次表述標記';
    }
    renderBars(data.years, series, counts);
    const countLabel = isExpression ? '選文篇數' : unit + '數合計';
    renderTable(['年度', ...series.map(({ label }) => label), countLabel], counts.map((row, index) => [
      data.years[index] + ' 年', ...row, totals[index],
    ]), {
      totals: ['合計', ...positions.map((_, index) => sum(counts.map(row => row[index]))), sum(totals)],
      numeric: Array.from({ length: positions.length + 1 }, (_, index) => index + 1),
    });
  }
  (material ?? topicGroup).addEventListener('change', render);
  render();
}

try {
  const response = await fetch('./data.json');
  if (!response.ok) throw new Error('讀取統計資料失敗');
  const data = await response.json();
  byId('year-range').textContent = data.years[0] + '–' + data.years.at(-1) + ' 年國中國文';
  if (page === 'pass-rates') initializePassRates(data);
  else initializeCounts(data);
} catch (error) {
  summary.textContent = '統計資料暫時無法載入，請重新整理頁面。';
  console.error(error);
}
