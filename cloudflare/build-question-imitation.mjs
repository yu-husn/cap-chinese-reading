import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';

const [source, destination] = process.argv.slice(2);
assert(source && destination, 'Usage: node build-question-imitation.mjs index.html destination.json');

const html = readFileSync(source, 'utf8');
function embedded(name) {
  const match = html.match(new RegExp(`<script id="${name}" type="application/json">([\\s\\S]*?)</script>`));
  assert(match, `Missing data: ${name}`);
  return JSON.parse(match[1]);
}

function selectLabels(id) {
  const match = html.match(new RegExp(`<select id="${id}"[^>]*>([\\s\\S]*?)</select>`));
  assert(match, `Missing select: ${id}`);
  return new Map([...match[1].matchAll(/<option value="([^"]+)">([^<]+)<\/option>/g)]
    .map(([, key, label]) => [key, label.trim()]));
}

function classificationsByQuestion(rows) {
  const result = new Map();
  for (const row of rows) {
    const [key] = row;
    const byYear = row.at(-1);
    for (const [year, numbers] of Object.entries(byYear)) {
      for (const number of numbers) {
        const ref = `${year}-${number}`;
        assert(!result.has(ref), `Duplicate classification: ${ref}`);
        result.set(ref, key);
      }
    }
  }
  return result;
}

const { articles, questions: catalog, topics: topicRows } = embedded('data');
const topics = topicRows.map(([, label]) => label);
assert.equal(new Set(topics).size, 10, 'Expected ten topic labels');
const articlesById = new Map(articles.map(article => [article[0], article]));
assert.equal(articlesById.size, articles.length, 'Duplicate article ID');

const rawFormats = selectLabels('material-type');
const formatOrder = ['classical-prose', 'classical-verse', 'modern-prose', 'modern-poetry', 'modern-chart'];
assert.deepEqual([...rawFormats.keys()].sort(), [...formatOrder].sort());
const formats = formatOrder.map(key => [key, key === 'classical-verse' ? '文言韻文' : rawFormats.get(key)]);
const modes = [...selectLabels('text-expression')];
assert.equal(modes.length, 4, 'Expected four expression modes');
const modeLabels = new Map(modes);

const skillRows = embedded('exam-reading-skills');
const directions = skillRows.map(([key, label]) => [key, label]);
assert.equal(new Map(directions).size, 6, 'Expected six direction labels');
const directionsByQuestion = classificationsByQuestion(skillRows);
const knowledgeRows = embedded('exam-knowledge-categories');
const knowledgeByQuestion = classificationsByQuestion(knowledgeRows);
const knowledgeLabels = new Map(knowledgeRows.map(([key, label]) => [key, label]));

const optionLabelDeclaration = html.match(/const optionLogicLabels = \[([\s\S]*?)\];/);
assert(optionLabelDeclaration, 'Missing option design labels');
const optionLabels = [...optionLabelDeclaration[1].matchAll(/'([^']+)'/g)].map(([, label]) => label);
assert.equal(optionLabels.length, 21, 'Expected twenty wrong-choice designs and the supported-content label');
const distractors = optionLabels.slice(1).map((label, index) => [String(index + 1), label]);
const distractorCodes = new Set(distractors.map(([code]) => Number(code)));

const difficultyDeclaration = html.match(/const passRateBands = \{([^}]+)\}/);
assert(difficultyDeclaration, 'Missing pass rate bands');
const difficultyLabels = { easy: '易', medium: '中', hard: '難' };
const difficultyBands = [...difficultyDeclaration[1].matchAll(/(easy|medium|hard):\s*\[(\d+),\s*(\d+)\]/g)]
  .map(([, key, low, high]) => [difficultyLabels[key], Number(low), Number(high)]);
assert.equal(new Set(difficultyBands.map(([label]) => label)).size, 3, 'Expected three difficulty bands');

const statisticsBuilder = readFileSync(new URL('./build-statistics.mjs', import.meta.url), 'utf8');
const primaryDeclaration = statisticsBuilder.match(/const mainQuestionFormat = new Map\(\[([\s\S]*?)\]\);/);
assert(primaryDeclaration, 'Missing primary question format overrides');
const primaryFamilyByQuestion = new Map([...primaryDeclaration[1].matchAll(/\['(\d{3}-\d+)',\s*'(classical|modern)'\]/g)]
  .map(([, ref, family]) => [ref, family]));

const rates = embedded('exam-pass-rates');
const answerKeys = embedded('exam-answer-keys');
const texts = embedded('exam-texts');
const examGroups = embedded('exam-groups');
const classifications = embedded('exam-text-classifications');
const topicOverrides = embedded('standalone-reading-topics');
const assessments = embedded('exam-official-assessments');
const { groups: subtypesByMode, questions: questionSubtypes } = embedded('exam-expression-subtypes');
const subtypeCodes = new Set(Object.values(subtypesByMode).flat().map(([code]) => code));
const optionDesigns = embedded('exam-option-logic');

const years = Object.keys(rates).sort((a, b) => Number(a) - Number(b));
const questions = Object.fromEntries(years.map(year => [year, []]));
const seen = new Set();
for (const [year, number, status, , note, ids, related = ids] of catalog) {
  const ref = `${year}-${number}`;
  assert(Number.isInteger(number) && number > 0 && questions[year] && !seen.has(ref), `Invalid question: ${ref}`);
  seen.add(ref);
  assert([0, 1, 2].includes(status), `Unknown status: ${ref}`);
  const reading = status !== 1;
  const direction = directionsByQuestion.get(ref) ?? null;
  const knowledge = knowledgeLabels.get(knowledgeByQuestion.get(ref)) ?? null;
  assert(reading ? direction && !knowledge : knowledge && !direction, `Invalid classification: ${ref}`);

  const group = examGroups[year]?.[number];
  const text = texts[year]?.[number];
  assert(typeof text === 'string' && text.trim(), `Missing question text: ${ref}`);
  let passage = null;
  if (group) {
    const [first, last] = group;
    assert(first <= number && number <= last, `Invalid group: ${ref}`);
    passage = texts[year][`${first}-${last}`];
    assert(typeof passage === 'string' && passage.trim(), `Missing group passage: ${ref}`);
  }

  const answer = answerKeys[year]?.[1]?.[number - 1];
  assert(['A', 'B', 'C', 'D'].includes(answer), `Missing official answer: ${ref}`);
  const rate = rates[year][number - 1];
  const bands = difficultyBands.filter(([, low, high]) => rate >= low && rate <= high);
  assert(Number.isInteger(rate) && bands.length === 1, `Invalid pass rate: ${ref}`);

  const pairs = classifications[year]?.[number];
  assert(Array.isArray(pairs) && pairs.every(([form, mode]) => rawFormats.has(form) && modeLabels.has(mode)),
    `Invalid material tags: ${ref}`);
  const questionFormats = [...new Set(pairs.map(([form]) => form))];
  const questionModes = [...new Set(pairs.map(([, mode]) => mode))];
  const primaryFamily = primaryFamilyByQuestion.get(ref);
  const primaryCandidates = primaryFamily ? questionFormats.filter(format => format.startsWith(`${primaryFamily}-`)) : [];
  const primaryFormat = primaryCandidates.length === 1 ? primaryCandidates[0] : null;

  const codes = new Set(questionSubtypes[year]?.[number] ?? []);
  assert([...codes].every(code => subtypeCodes.has(code)), `Unknown expression subtype: ${ref}`);
  const expressionTags = modes.filter(([mode]) => questionModes.includes(mode)).map(([mode, label]) => {
    const details = subtypesByMode[mode].filter(([code]) => codes.has(code)).map(([, detail]) => detail);
    return details.length ? `${label}—${[...new Set(details)].join('、')}` : label;
  });

  const choices = optionDesigns[ref] ?? {};
  assert(Object.keys(choices).every(letter => ['A', 'B', 'C', 'D'].includes(letter)), `Invalid option label: ${ref}`);
  const questionDistractors = [...new Set(Object.values(choices)
    .map(([code]) => code).filter(code => distractorCodes.has(code)).map(String))];
  const wrongChoiceDesigns = ['A', 'B', 'C', 'D'].filter(letter => letter !== answer)
    .map(letter => choices[letter]?.[0]).map(code => distractorCodes.has(code) ? String(code) : null);
  const distractorTags = [...new Set(Object.values(choices).flatMap(([code]) => {
    if (distractorCodes.has(code)) return [optionLabels[code]];
    return typeof code === 'string' ? [code] : [];
  }))];

  assert([...ids, ...related].every(id => articlesById.has(id)), `Unknown reading: ${ref}`);
  const titles = [...new Set(ids.map(id => articlesById.get(id)[3]))];
  const topicIndex = reading ? (topicOverrides[year]?.[number] ?? articlesById.get(ids[0])?.[5]) : undefined;
  const topic = topicIndex === undefined ? null : topics[topicIndex - 1];
  assert(topic !== undefined, `Unknown topic: ${ref}`);
  const assessment = assessments[ref] ?? null;
  assert(assessment === null || (reading ? ['文意理解', '文本評鑑'].includes(assessment) : assessment === '語文知識'),
    `Invalid official assessment: ${ref}`);

  questions[year].push({
    number, title: titles.join('／') || note || `第 ${number} 題`, rate, difficulty: bands[0][0],
    topic, formats: questionFormats, primaryFormat, modes: questionModes, materialPairs: pairs,
    expressionTags, direction, distractors: questionDistractors, wrongChoiceDesigns, distractorTags, assessment, knowledge, answer, text, passage,
  });
}

for (const year of years) {
  const entries = questions[year].sort((a, b) => a.number - b.number);
  assert(entries.length === rates[year].length && entries.length === answerKeys[year]?.[1]?.length &&
    entries.every(({ number }, index) => number === index + 1), `Incomplete question set: ${year}`);
}

for (const refs of [directionsByQuestion.keys(), knowledgeByQuestion.keys(), Object.keys(assessments), Object.keys(optionDesigns)]) {
  assert([...refs].every(ref => seen.has(ref)), 'Classification references an unknown question');
}

writeFileSync(destination, JSON.stringify({ years, difficultyBands, topics, formats, modes, directions, distractors, questions }) + '\n');
