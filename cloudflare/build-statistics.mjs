import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';

const [source, destination] = process.argv.slice(2);
const html = readFileSync(source, 'utf8');
const embedded = name => {
  const match = html.match(new RegExp(`<script id="${name}" type="application/json">([\\s\\S]*?)</script>`));
  assert(match, `Missing data: ${name}`);
  return JSON.parse(match[1]);
};

const { articles, questions, topics } = embedded('data');
const rates = embedded('exam-pass-rates');
const examGroups = embedded('exam-groups');
const textClasses = embedded('exam-text-classifications');
const skills = embedded('exam-reading-skills');
const subtypes = embedded('exam-expression-subtypes');
const years = Object.keys(rates).sort((a, b) => Number(a) - Number(b));
const yearIndex = new Map(years.map((year, index) => [Number(year), index]));
const modeLabels = new Map([
  ['narrative', '記敘'], ['expository', '說明'], ['lyrical', '抒情'], ['argumentative', '議論'],
]);
const materialOf = new Map([
  ['modern-prose', 'modern'], ['modern-poetry', 'modern'],
  ['classical-prose', 'classical'], ['classical-verse', 'classical'], ['modern-chart', 'chart'],
]);
const materialGroups = ['all', 'modern', 'classical', 'chart'];
const typeLabels = skills.map(([, name]) => name);
const topicGroups = new Map();
for (const [index, [group]] of topics.entries()) {
  if (!topicGroups.has(group)) topicGroups.set(group, []);
  topicGroups.get(group).push(index);
}
const emptyYears = width => years.map(() => Array(width).fill(0));
const tabulation = (keys, groups = materialGroups) => Object.fromEntries(groups.map(key => [
  key, { counts: emptyYears(keys.length), totals: years.map(() => 0) },
]));

const articleStats = tabulation([...modeLabels.keys()]);
const modernWithCharts = { counts: emptyYears(modeLabels.size), totals: years.map(() => 0) };
const directionStats = tabulation(typeLabels, [...materialGroups, 'modernWithCharts']);
const topicStats = emptyYears(topics.length);
const articleFormatStats = emptyYears(2);
const mainQuestionFormat = new Map([
  ['103-16', 'classical'], ['103-26', 'classical'], ['104-26', 'classical'], ['105-28', 'classical'],
  ['106-5', 'classical'], ['106-25', 'classical'], ['106-29', 'classical'], ['106-30', 'classical'],
  ['107-25', 'classical'], ['108-15', 'classical'], ['108-17', 'classical'], ['108-34', 'classical'],
  ['108-35', 'modern'], ['108-40', 'classical'],
  ['110-48', 'classical'],
]);
const articleFormatQuestions = Object.fromEntries(years.map(year => [year, [[], []]]));
const passRates = Object.fromEntries(years.map(year => [year, []]));
const knowledgeQuestions = new Set(questions.filter(([, , status]) => status === 1)
  .map(([year, number]) => `${year}-${number}`));
const optionLabels = [...html.match(/const optionLogicLabels = \[([\s\S]*?)\];/)[1].matchAll(/'([^']+)'/g)]
  .map(([, label]) => label);
const guide = html.match(/const distractorGuide = \[([\s\S]*?)\n\];/)[1];
const guideGroups = [...guide.matchAll(/^  \['([^']+)', \[\n([\s\S]*?)^  \]\],?$/gm)];
const distractorTypes = guideGroups.flatMap(([, group, entries], groupIndex) =>
  [...entries.matchAll(/^    \[(\d+),/gm)].map(([, code], index) => ({
    code: Number(code), label: optionLabels[Number(code)], group, groupIndex, number: `${groupIndex + 1}-${index + 1}`,
  })));
assert.equal(distractorTypes.length, optionLabels.length - 1);
assert.deepEqual(distractorTypes.map(({ code }) => code).sort((a, b) => a - b), optionLabels.slice(1).map((_, index) => index + 1));
const categoryPosition = new Map(distractorTypes.map(({ code }, index) => [code, index]));
distractorTypes.push({ code: 'other', label: '個別標記', group: '個別標記', groupIndex: guideGroups.length });
const optionCounts = emptyYears(distractorTypes.length);
const individualOptions = [];
const answerKeys = embedded('exam-answer-keys');
const optionLogic = embedded('exam-option-logic');

for (const [ref, options] of Object.entries(optionLogic)) {
  if (knowledgeQuestions.has(ref)) continue;
  const [year, number] = ref.split('-').map(Number);
  const index = yearIndex.get(year);
  const answer = answerKeys[year]?.[1]?.[number - 1];
  assert(index !== undefined && answer && Object.keys(options).every(letter => 'ABCD'.includes(letter)), ref);
  const designed = Object.entries(options).filter(([, [code]]) => code !== 0);
  if (Object.hasOwn(options, answer)) {
    assert.equal(Object.keys(options).length, 4, ref);
    assert.deepEqual(designed.map(([letter]) => letter), [answer], ref);
  } else {
    assert.equal(designed.length, 3, ref);
  }
  for (const [letter, [code, explanation]] of designed) {
    if (typeof code === 'string') {
      optionCounts[index][distractorTypes.length - 1]++;
      individualOptions.push({ year, number, letter, label: code, explanation });
    } else {
      assert(categoryPosition.has(code), ref);
      optionCounts[index][categoryPosition.get(code)]++;
    }
  }
}
const codesToMode = new Map(Object.entries(subtypes.groups)
  .flatMap(([mode, items]) => items.map(([code]) => [code, mode])));
const questionToSkill = new Map();
for (const [type, [, , , byYear]] of skills.entries()) {
  for (const [year, numbers] of Object.entries(byYear)) {
    for (const number of numbers) {
      const key = `${year}-${number}`;
      assert(!questionToSkill.has(key), key);
      questionToSkill.set(key, type);
    }
  }
}
const officialAssessments = embedded('exam-official-assessments');
for (const [ref, assessment] of Object.entries(officialAssessments)) {
  const matches = assessment === '語文知識' ? knowledgeQuestions.has(ref) :
    (assessment === '文意理解' || assessment === '文本評鑑') && questionToSkill.has(ref);
  assert(matches, `Official assessment does not match classification: ${ref}`);
}

const articlePairs = new Map(articles.map(([id]) => [id, new Map()]));
const articleModes = new Map(articles.map(([id]) => [id, new Set((subtypes.articles[id] ?? [])
  .map(code => {
    assert(codesToMode.has(code), code);
    return codesToMode.get(code);
  }))]));

for (const [year, number, status, , , ids] of [...questions].sort((a, b) => a[0] - b[0] || a[1] - b[1])) {
  const index = yearIndex.get(year);
  const passRate = rates[year]?.[number - 1];
  assert(index !== undefined && Number.isFinite(passRate) && passRate >= 0 && passRate <= 100, `${year}-${number}`);
  assert(!passRates[year].some(([question]) => number === question), `${year}-${number}`);
  passRates[year].push([number, passRate, status === 1 ? 'knowledge' : 'reading']);

  const pairs = textClasses[year][number];
  assert(pairs.every(([form, mode]) => materialOf.has(form) && modeLabels.has(mode)), `${year}-${number}`);
  const ref = `${year}-${number}`;
  const formats = new Set(pairs.map(([form]) => materialOf.get(form) === 'classical' ? 'classical' : 'modern'));
  const main = mainQuestionFormat.get(ref) ?? (formats.size <= 1 ? [...formats][0] ?? 'modern' : undefined);
  assert(main, `Missing primary question format: ${ref}`);
  const formatIndex = Number(main === 'classical');
  articleFormatStats[index][formatIndex]++;
  articleFormatQuestions[year][formatIndex].push(number);
  if (status !== 1) {
    const type = questionToSkill.get(ref);
    assert(type >= 0, ref);
    const materials = new Set(['all', ...pairs.map(([form]) => materialOf.get(form))]);
    if (materials.has('modern') || materials.has('chart')) materials.add('modernWithCharts');
    for (const material of materials) {
      directionStats[material].counts[index][type]++;
      directionStats[material].totals[index]++;
    }
  }

  // The ordered prose slots identify separate readings in paired question sets.
  // Supporting charts remain part of the question-level material classification.
  const proseSlots = pairs.filter(([form]) => form !== 'modern-chart');
  const articleSlots = proseSlots.length ? proseSlots : pairs;
  for (const [slot, [form, mode]] of articleSlots.entries()) {
    const related = ids.length > 1 && ids.length === articleSlots.length ? [ids[slot]] : ids;
    for (const id of related) {
      const modes = articleModes.get(id);
      assert(modes, id);
      if (modes.size && !modes.has(mode)) continue;
      const materials = articlePairs.get(id);
      const matched = materials.get(mode) ?? new Set();
      matched.add(materialOf.get(form));
      materials.set(mode, matched);
    }
  }
}

assert.equal(Object.values(passRates).flat().length, Object.values(rates).flat().length);
assert.equal(directionStats.all.totals.reduce((a, b) => a + b, 0), questionToSkill.size);

const questionGroups = Object.fromEntries(years.map(year => {
  const questions = examGroups[year] ?? {};
  const ranges = [];
  for (const [number, [start, end]] of Object.entries(questions)) {
    assert(start <= Number(number) && Number(number) <= end && end <= rates[year].length, `${year}-${number}`);
    if (Number(number) !== start) continue;
    for (let member = start; member <= end; member++) {
      assert(questions[member]?.[0] === start && questions[member]?.[1] === end, `${year}-${member}`);
    }
    ranges.push([start, end]);
  }
  return [year, ranges];
}));

// The official structure tables list 語文知識, 文意理解, and 評鑑, in that order.
const officialQuestions = JSON.parse(readFileSync(new URL('./official-question-types.json', import.meta.url), 'utf8'));
const questionTypes = {
  labels: ['閱讀理解（文意理解）', '閱讀理解（文本評鑑）', '語文知識'],
  years: [],
  counts: [],
  sources: [],
};
const total = values => values.reduce((sum, value) => sum + value, 0);
for (const { year, single, grouped, file, page } of officialQuestions) {
  const groupSize = total(questionGroups[year].map(([start, end]) => end - start + 1));
  assert.equal(total(grouped), groupSize, `Official grouped total for ${year}`);
  assert.equal(total(single) + total(grouped), passRates[year].length, `Official book size for ${year}`);
  const itemAssessments = passRates[year].map(([number]) => officialAssessments[`${year}-${number}`]);
  if (itemAssessments.every(Boolean)) {
    const types = ['語文知識', '文意理解', '文本評鑑'];
    const inGroup = number => questionGroups[year].some(([first, last]) => number >= first && number <= last);
    const countTypes = grouped => types.map(type => itemAssessments.filter((value, index) =>
      value === type && inGroup(passRates[year][index][0]) === grouped).length);
    assert.deepEqual(countTypes(false), single, `Official single-item assessments for ${year}`);
    assert.deepEqual(countTypes(true), grouped, `Official grouped assessments for ${year}`);
  }
  questionTypes.years.push(String(year));
  questionTypes.counts.push([single[1] + grouped[1], single[2] + grouped[2], single[0] + grouped[0]]);
  questionTypes.sources.push({ url: `https://drive.google.com/file/d/${file}/view`, page });
}

// Main formats for readings that contain quotations or more than one medium.
const primaryMaterial = new Map([
  ['108-34', 'classical'], // The official explanation treats the bonsai selection as classical.
  ['108-35-36', 'modern'], // The essay quotes Classical Chinese within modern prose.
  ['112-21', 'chart'], // Tea export table is the catalogued reading unit.
  ['114-6', 'chart'], // The infographic itself is the catalogued reading unit.
]);
const modeKeys = [...modeLabels.keys()];
for (const [id, year, , , , topic] of articles) {
  const index = yearIndex.get(year);
  const pairs = articlePairs.get(id);
  const tagged = articleModes.get(id);
  const modes = tagged.size ? tagged : new Set(pairs.keys());
  const materials = new Set([...pairs.values()].flatMap(set => [...set]));
  const material = primaryMaterial.get(id) ?? (materials.size === 1 ? [...materials][0] : undefined);
  assert(modes.size && index !== undefined && topics[topic - 1], id);
  assert(materialGroups.includes(material) && material !== 'all', `Missing primary format for ${id}`);
  articleStats.all.totals[index]++;
  articleStats[material].totals[index]++;
  topicStats[index][topic - 1]++;
  if (material !== 'classical') modernWithCharts.totals[index]++;
  for (const mode of modes) {
    const modeIndex = modeKeys.indexOf(mode);
    assert(modeIndex >= 0, id);
    articleStats.all.counts[index][modeIndex]++;
    articleStats[material].counts[index][modeIndex]++;
    if (material !== 'classical') modernWithCharts.counts[index][modeIndex]++;
  }
}
assert.equal(articlePairs.size, articles.length);

writeFileSync(destination, JSON.stringify({
  years,
  passRates,
  questionGroups,
  questionTypes,
  articleFormats: { labels: ['白話（含圖表）', '文言文'], counts: articleFormatStats, questions: articleFormatQuestions },
  articles: { labels: [...modeLabels.values()], groups: { ...articleStats, modernWithCharts } },
  directions: { labels: typeLabels, groups: directionStats },
  distractors: { types: distractorTypes, counts: optionCounts, individualOptions },
  topics: {
    labels: topics.map(([, label]) => label),
    groups: Object.fromEntries(topicGroups),
    counts: topicStats,
  },
}) + '\n');
