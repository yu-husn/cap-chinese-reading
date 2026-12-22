const byId = id => document.getElementById(id);
const page = document.body.dataset.page;
const plot = byId('plot');
const plotTitle = byId('plot-title');
const legend = byId('legend');
const summary = byId('summary');
const table = byId('values');
const deepGreen = ['#124537', '#3B7562', '#8CBDA2'];
const coral = ['#B95064', '#DF8695', '#F3BFC7'];
const ultramarine = ['#133C85', '#487AAA', '#91B8E4', '#CCDEF4'];
const palette = [deepGreen[0], coral[0], ultramarine[0], deepGreen[1], coral[1], ultramarine[1]];
const topicPalette = [...deepGreen, ...coral, ...ultramarine];
const sum = values => values.reduce((total, value) => total + value, 0);
const integer = new Intl.NumberFormat('zh-TW');
const percent = value => value.toFixed(1) + '%';
const share = (value, total) => total ? percent(value * 100 / total) : '—';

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

function renderTable(headers, rows, { totals, numeric, target = table } = {}) {
  target.tHead.replaceChildren(tableRow(headers, { header: true, numeric }));
  target.tBodies[0].replaceChildren(...rows.map(row => tableRow(row, { numeric })));
  if (totals) target.createTFoot().replaceChildren(tableRow(totals, { numeric }));
  else target.deleteTFoot();
}

function renderLegend(target, series) {
  target.hidden = !series.length;
  target.replaceChildren(...series.map(({ label, color }) => {
    const item = element('li');
    const swatch = element('span', undefined, 'legend-swatch');
    swatch.style.backgroundColor = color;
    item.append(swatch, element('span', label));
    return item;
  }));
}

function barTextColor(hex) {
  const [red, green, blue] = hex.slice(1).match(/../g).map(part => {
    const channel = Number.parseInt(part, 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue > 0.179 ? '#000' : '#fff';
}

function renderBars(rows, series = []) {
  const maximum = Math.max(1, ...rows.map(({ segments }) => sum(segments.map(({ value }) => value))));
  const minimumTrack = Math.max(0, ...rows.flatMap(({ segments }) => segments
    .filter(({ value }) => value > 0)
    .map(({ value }) => maximum / value * (String(value).length * 0.6 + 0.3))));
  const bars = element('ul', undefined, 'bars');
  bars.style.setProperty('--bar-track-minimum', minimumTrack + 'rem');
  bars.setAttribute('aria-hidden', 'true');
  for (const { label, segments } of rows) {
    const row = element('li', undefined, 'bar-row');
    const track = element('div', undefined, 'bar-track');
    for (const { label: category, color, value } of segments) {
      if (!value) continue;
      const width = value / maximum * 100;
      const bar = element('span', value, 'bar-segment');
      bar.style.flexBasis = width + '%';
      bar.style.backgroundColor = color;
      bar.style.color = barTextColor(color);
      bar.title = category + '　' + value;
      track.append(bar);
    }
    row.append(element('span', label, 'bar-label'), track, element('span', sum(segments.map(({ value }) => value)), 'bar-total'));
    bars.append(row);
  }
  plot.removeAttribute('aria-hidden');
  plot.classList.add('bar-scroll');
  plot.setAttribute('role', 'region');
  plot.setAttribute('aria-label', '長條圖，可左右滑動。完整數值見下方表格。');
  plot.tabIndex = 0;
  plot.replaceChildren(bars);
  plot.scrollLeft = 0;
  renderLegend(legend, series);
}

function renderAnnualCounts(years, series, counts, totals, totalLabel, { shares = false, sources, classicalQuestions } = {}) {
  renderBars(years.map((year, index) => ({
    label: year + ' 年',
    segments: series.map((item, position) => ({ ...item, value: counts[index][position] })),
  })), series);
  const labels = series.map(({ label }) => label);
  const headers = ['年度', ...labels, totalLabel];
  if (shares) headers.push(...labels.map(label => label + '占比'));
  const numeric = headers.slice(1).map((_, index) => index + 1);
  if (sources) headers.push('官方試題說明');
  if (classicalQuestions) headers.push('文言文題號');
  const rows = counts.map((row, index) => {
    const year = years[index];
    const cells = [year + ' 年', ...row, totals[index]];
    if (shares) cells.push(...row.map(value => share(value, totals[index])));
    if (sources) {
      const link = element('a', 'PDF 第 ' + sources[index].page + ' 頁');
      link.href = sources[index].url;
      cells.push(link);
    }
    if (classicalQuestions) {
      const questions = classicalQuestions[year][1];
      const details = element('details');
      details.append(element('summary', '查看 ' + questions.length + ' 題'));
      questions.forEach((number, position) => {
        const link = element('a', String(number));
        link.href = '../#' + new URLSearchParams({ view: 'questions', year, q: year + '/' + number });
        link.setAttribute('aria-label', year + ' 年第 ' + number + ' 題');
        if (position) details.append('、');
        details.append(link);
      });
      cells.push(details);
    }
    return cells;
  });
  const grandTotal = sum(totals);
  const byType = series.map((_, index) => sum(counts.map(row => row[index])));
  const totalRow = ['合計', ...byType, grandTotal];
  if (shares) totalRow.push(...byType.map(value => share(value, grandTotal)));
  if (sources) totalRow.push('');
  if (classicalQuestions) totalRow.push('');
  renderTable(headers, rows, { totals: totalRow, numeric });
}

function drawLines(canvas, series, {
  questionCount = 0, sections = [], rateTicks = null, expandedRange = null, formatPointLabel,
} = {}) {
  const points = series.flatMap(item => item.points);
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  if (!width || !height || !points.length) return;
  const pixelRatio = window.devicePixelRatio || 1;
  canvas.width = Math.round(width * pixelRatio);
  canvas.height = Math.round(height * pixelRatio);
  const context = canvas.getContext('2d');
  context.scale(pixelRatio, pixelRatio);
  const byQuestion = questionCount > 0;
  const fixedScale = byQuestion || rateTicks !== null;
  const left = 42, right = width - (formatPointLabel ? 30 : 17), top = byQuestion ? 35 : 18, bottom = height - 35;
  const min = fixedScale ? 0 : Math.min(50, Math.floor(Math.min(...points.map(point => point.rate)) / 10) * 10);
  const max = fixedScale ? 100 : Math.max(80, Math.ceil(Math.max(...points.map(point => point.rate)) / 10) * 10);
  const [lower, upper] = expandedRange ?? [min, max];
  const endShare = 0.1;
  function rateFraction(rate) {
    if (!expandedRange) return (rate - min) / (max - min);
    if (rate <= lower) return endShare * (rate - min) / (lower - min);
    if (rate >= upper) return 1 - endShare + endShare * (rate - upper) / (max - upper);
    return endShare + (1 - 2 * endShare) * (rate - lower) / (upper - lower);
  }
  const y = rate => bottom - rateFraction(rate) * (bottom - top);
  const first = byQuestion ? 1 : points[0].position;
  const last = byQuestion ? questionCount : points.at(-1).position;
  const x = position => first === last ? (left + right) / 2 : left + (position - first) / (last - first) * (right - left);

  context.font = '600 12px system-ui, sans-serif';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  for (const [start, end, grouped] of sections) {
    const from = start === first ? left : x(start - 0.5);
    const to = end === last ? right : x(end + 0.5);
    context.fillStyle = grouped ? '#e9effa' : '#e9f3ee';
    context.fillRect(from, top, to - from, bottom - top);
    context.fillStyle = grouped ? '#133c85' : '#124537';
    if (to - from >= 32) context.fillText(grouped ? '題組' : '單題', (from + to) / 2, top - 12);
    if (start !== first) {
      context.strokeStyle = '#657970';
      context.lineWidth = 1;
      context.setLineDash([4, 4]);
      context.beginPath();
      context.moveTo(from, top);
      context.lineTo(from, bottom);
      context.stroke();
      context.setLineDash([]);
    }
  }

  context.font = '12px system-ui, sans-serif';
  context.textAlign = 'right';
  context.textBaseline = 'middle';
  context.fillStyle = '#4b6157';
  const tickStep = fixedScale ? 20 : 10;
  const ticks = rateTicks ?? Array.from({ length: 1 + (max - min) / tickStep }, (_, index) => min + index * tickStep);
  for (const rate of ticks) {
    context.strokeStyle = '#d7dfd7';
    context.lineWidth = 1;
    context.beginPath();
    context.moveTo(left, y(rate));
    context.lineTo(right, y(rate));
    context.stroke();
    context.fillText(rate + '%', left - 7, y(rate));
  }
  if (expandedRange) {
    context.strokeStyle = '#657970';
    context.lineWidth = 1;
    context.beginPath();
    for (const rate of expandedRange) {
      const change = y(rate);
      context.moveTo(left - 3, change + 3);
      context.lineTo(left + 3, change - 3);
      context.moveTo(left - 3, change + 7);
      context.lineTo(left + 3, change + 1);
    }
    context.stroke();
  }

  context.lineWidth = 2.3;
  context.lineJoin = 'round';
  for (const { color, points } of series) {
    context.strokeStyle = color;
    context.fillStyle = color;
    context.beginPath();
    points.forEach(({ position, rate }, index) => {
      if (index === 0) context.moveTo(x(position), y(rate));
      else context.lineTo(x(position), y(rate));
    });
    context.stroke();
    for (const point of points) {
      context.beginPath();
      context.arc(x(point.position), y(point.rate), byQuestion ? 2.8 : 4, 0, Math.PI * 2);
      context.fill();
    }
  }

  if (formatPointLabel) {
    context.save();
    context.font = '600 12px system-ui, sans-serif';
    context.textAlign = 'center';
    context.textBaseline = 'bottom';
    context.strokeStyle = '#fffefa';
    context.lineWidth = 3;
    for (const { color, points } of series) {
      context.fillStyle = color;
      for (const { position, rate } of points) {
        const label = formatPointLabel(rate);
        const labelX = x(position), labelY = y(rate) - 6;
        context.strokeText(label, labelX, labelY);
        context.fillText(label, labelX, labelY);
      }
    }
    context.restore();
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

function initializePassRates({ years, passRates, questionGroups }) {
  const yearSelect = byId('year');
  const scope = byId('scope');
  const officialSource = byId('official-pass-source');
  const officialRoot = 'https://cap.rcpet.edu.tw/';
  yearSelect.append(...years.map(year => new Option(year + ' 年', year)));
  let points;
  let questionCount = 0;
  let sections = [];
  const draw = () => drawLines(plot, [{ color: '#23664f', points }], { questionCount, sections });
  function render() {
    const byQuestion = yearSelect.value !== 'all';
    const type = scope.options[scope.selectedIndex].textContent;
    const selectRows = year => passRates[year].filter(([, , group]) => scope.value === 'all' || group === scope.value);
    let sectionLabel = '';
    sections = [];
    questionCount = 0;
    if (byQuestion) {
      const year = yearSelect.value;
      const rows = selectRows(year);
      questionCount = passRates[year].length;
      const groups = questionGroups[year];
      for (let number = 1; number <= questionCount; number++) {
        const grouped = groups.some(([start, end]) => number >= start && number <= end);
        const previous = sections.at(-1);
        if (previous && previous[2] === grouped) previous[1] = number;
        else sections.push([number, number, grouped]);
      }
      sectionLabel = sections.map(([start, end, grouped]) =>
        (grouped ? '題組' : '單題') + ' ' + (start === end ? start : start + '～' + end) + ' 題').join('　');
      points = rows.map(([number, rate]) => ({ position: number, rate }));
      plotTitle.textContent = year + ' 年逐題通過率';
      summary.textContent = type + '　' + rows.length + ' 題　｜　原卷 ' + sectionLabel;
      officialSource.href = officialRoot + 'exam/' + year + '/' + year + 'exam.html';
      officialSource.textContent = year + ' 年心測中心試題本與通過率';
      renderTable(['題號', '試題形式', '考題類型', '全國通過率', '原題'], rows.map(([number, rate, group]) => {
        const range = groups.find(([start, end]) => number >= start && number <= end);
        const form = range ? '題組（' + range.join('～') + '）' : '單題';
        const link = element('a', '查看原題');
        link.href = '../#' + new URLSearchParams({ view: 'questions', year, q: year + '/' + number });
        return [number, form, group === 'reading' ? '閱讀理解' : '語文知識', rate + '%', link];
      }), { numeric: [3] });
    } else {
      const aggregates = years.map(year => {
        const rows = selectRows(year);
        return { year, count: rows.length, rate: sum(rows.map(([, rate]) => rate)) / rows.length };
      });
      points = aggregates.map(({ year, rate }) => ({ position: Number(year), rate }));
      plotTitle.textContent = '各年平均單題通過率';
      summary.textContent = type + '　' + integer.format(sum(aggregates.map(({ count }) => count))) + ' 題';
      officialSource.href = officialRoot + 'examination.html';
      officialSource.textContent = '心測中心歷屆試題本與全國通過率';
      renderTable(['年度', '題數', '平均單題通過率'],
        aggregates.map(({ year, count, rate }) => [year + ' 年', count, percent(rate)]), { numeric: [1, 2] });
    }
    plot.setAttribute('aria-label', plotTitle.textContent + '折線圖。' + (sectionLabel ? sectionLabel + '。' : '') + '數值見下方表格。');
    draw();
  }
  yearSelect.addEventListener('change', render);
  scope.addEventListener('change', render);
  render();
  new ResizeObserver(draw).observe(plot);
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
    const colors = isTopic ? topicPalette : palette;
    const series = positions.map(index => ({ label: source.labels[index], color: colors[index] }));
    const label = isTopic ? topicGroup.selectedOptions[0].textContent : material.selectedOptions[0].textContent;
    const unit = isTopic || isExpression ? '篇' : '題';
    plotTitle.textContent = isTopic ? '各年選文主題篇數' : isExpression ? '各年文章表述篇數' : '各年命題方向題數';
    summary.textContent = label + '　' + integer.format(sum(totals)) + ' ' + unit;
    const incidences = sum(counts.map(sum));
    if (isExpression && incidences !== sum(totals)) {
      summary.textContent += '　｜　' + integer.format(incidences) + ' 次表述標記';
    }
    const countLabel = isExpression ? '選文篇數' : unit + '數合計';
    renderAnnualCounts(data.years, series, counts, totals, countLabel);
  }
  (material ?? topicGroup).addEventListener('change', render);
  render();
}

function initializeTypes(data) {
  const questions = page === 'question-types';
  const { labels, counts, sources, years = data.years } = questions ? data.questionTypes : data.articleFormats;
  const totals = counts.map(sum);
  const series = labels.map((label, index) => ({ label, color: palette[index] }));
  const total = sum(totals);
  plotTitle.textContent = questions ? '各年考題類型題數' : '各年文章體裁題數';
  const byType = labels.map((label, index) => {
    const count = sum(counts.map(row => row[index]));
    return label + ' ' + integer.format(count) + ' 題' + (questions ? '' : '（' + share(count, total) + '）');
  });
  summary.textContent = byType.join('　｜　');
  renderAnnualCounts(years, series, counts, totals, '題數合計', {
    shares: !questions, sources, classicalQuestions: questions ? undefined : data.articleFormats.questions,
  });
  if (!questions) initializeFormatRates(data);
}

function initializeFormatRates({ years, passRates, articleFormats }) {
  const rateText = rate => rate.toFixed(2) + '%';
  const averages = years.map(year => {
    const byNumber = new Map(passRates[year]);
    const [modern, classical] = articleFormats.questions[year];
    const average = numbers => sum(numbers.map(number => byNumber.get(number))) / numbers.length;
    return [average(classical), average(modern), average([...byNumber.keys()])];
  });
  const series = [
    { label: '文言文', color: ultramarine[0] },
    { label: '白話（含圖表）', color: coral[0] },
    { label: '全卷', color: deepGreen[1] },
  ].map((item, index) => ({
    ...item, points: years.map((year, row) => ({ position: Number(year), rate: averages[row][index] })),
  }));
  renderTable(['年度', ...series.map(({ label }) => label)], years.map((year, index) => [
    year + ' 年', ...averages[index].map(rateText),
  ]), { target: byId('format-rate-values'), numeric: [1, 2, 3] });
  renderLegend(byId('format-rate-legend'), series);
  const canvas = byId('format-rate-plot');
  const draw = () => drawLines(canvas, series, {
    rateTicks: [0, 40, 50, 60, 70, 100],
    expandedRange: [40, 80],
    formatPointLabel: rateText,
  });
  draw();
  new ResizeObserver(draw).observe(canvas);
}

function initializeDistractors({ years, distractors: { types, counts, individualOptions } }) {
  const year = byId('year');
  const type = byId('distractor-type');
  const details = byId('individual-options');
  const labels = types.map(item => `${item.number ?? (item.groupIndex + 1)}　${item.label}`);
  const colorOf = item => item.code === 'other' ? '#53615a' : palette[item.groupIndex];
  const groups = Array.from(new Map(types.map(item => [
    item.group, {
      label: `${item.groupIndex + 1}　${item.group}`,
      color: colorOf(item),
    },
  ])).values());
  year.append(...years.map(value => new Option(value + ' 年', value)));
  type.append(...types.map((item, index) => new Option(labels[index], String(index))));

  function render() {
    const selectedYear = year.value;
    const indices = selectedYear === 'all' ? years.map((_, index) => index) : [years.indexOf(selectedYear)];
    const allTypes = type.value === 'all';
    const positions = allTypes ? types.map((_, index) => index) : [Number(type.value)];
    const byYear = indices.map(index => sum(positions.map(position => counts[index][position])));
    const byType = positions.map(position => sum(indices.map(index => counts[index][position])));
    const selection = selectedYear === 'all' ? '歷屆' : selectedYear + ' 年';
    const separate = sum(indices.map(index => counts[index].at(-1)));
    plotTitle.textContent = allTypes ? selection + '各類錯答設計選項數' : labels[positions[0]] + '的選項數';
    summary.textContent = integer.format(sum(byYear)) + ' 個選項';
    if (allTypes && separate) {
      summary.textContent += '　｜　20 種分類 ' + integer.format(sum(byYear) - separate) + ' 個，個別標記 ' + separate + ' 個';
    }

    const mark = (position, value) => ({
      label: types[position].code === 'other' ? labels[position] : types[position].label,
      color: colorOf(types[position]),
      value,
    });
    plot.classList.toggle('category-bars', allTypes);
    if (allTypes) {
      renderBars(positions.map((position, index) => ({
        label: labels[position], segments: [mark(position, byType[index])],
      })), groups);
    } else {
      const position = positions[0];
      renderBars(indices.map((index, row) => ({
        label: years[index] + ' 年', segments: [mark(position, byYear[row])],
      })));
    }

    const allYears = selectedYear === 'all';
    const headers = ['錯答設計', ...indices.map(index => years[index] + ' 年'), ...(allYears ? ['合計'] : [])];
    renderTable(headers, positions.map((position, row) => [
      labels[position], ...indices.map(index => counts[index][position]), ...(allYears ? [byType[row]] : []),
    ]), {
      totals: ['合計', ...byYear, ...(allYears ? [sum(byYear)] : [])],
      numeric: headers.slice(1).map((_, index) => index + 1),
    });

    const showIndividual = allTypes || types[positions[0]].code === 'other';
    const examples = showIndividual ? individualOptions.filter(item =>
      selectedYear === 'all' || String(item.year) === selectedYear) : [];
    details.hidden = !examples.length;
    details.querySelector('ul').replaceChildren(...examples.map(({ year, number, letter, label, explanation }) => {
      const item = element('li');
      const link = element('a', `${year} 年第 ${number} 題（${letter}）`);
      link.href = '../#' + new URLSearchParams({ view: 'questions', year, q: year + '/' + number, from: 'distractors', option: letter });
      item.append(link, document.createTextNode('　' + label + '。' + (explanation ?? '')));
      return item;
    }));
  }
  year.addEventListener('change', render);
  type.addEventListener('change', render);
  render();
}

try {
  const response = await fetch('./data.json');
  if (!response.ok) throw new Error('讀取統計資料失敗');
  const data = await response.json();
  byId('year-range').textContent = data.years[0] + '–' + data.years.at(-1) + ' 年國中國文';
  if (page === 'pass-rates') initializePassRates(data);
  else if (page === 'distractor-designs') initializeDistractors(data);
  else if (page === 'question-types' || page === 'article-formats') initializeTypes(data);
  else initializeCounts(data);
} catch (error) {
  summary.textContent = '統計資料暫時無法載入，請重新整理頁面。';
  console.error(error);
}
