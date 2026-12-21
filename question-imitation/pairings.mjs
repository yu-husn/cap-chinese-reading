function ranked(values) {
  const counts = new Map();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return [...counts].sort(([, first], [, second]) => second - first);
}

function statementQuestion(text) {
  const stem = text.normalize('NFKC').split(/\(\s*A\s*\)/, 1)[0].replace(/[\s\uE000\uE001]/g, '');
  return /何者(?:正確|最恰當)\?/.test(stem);
}

export function summarizePairing(questions, format, mode) {
  const matches = Object.entries(questions).reverse().flatMap(([year, entries]) => entries
    .filter(question => question.direction && question.materialPairs.some(([form, expression]) => form === format && expression === mode))
    .map(question => ({ ...question, year })));
  const statements = matches.filter(({ text }) => statementQuestion(text));
  const designSample = statements.length ? statements : matches;
  const directionCounts = ranked(matches.map(({ direction }) => direction));
  const designCounts = ranked(designSample.flatMap(({ distractors }) => distractors));
  const pronouns = format === 'classical-prose' && mode === 'narrative'
    ? statements.filter(({ distractors }) => distractors.includes('2')) : [];
  const examples = [...new Set([...pronouns, ...designSample])].slice(0, 3);
  return { count: matches.length, statementCount: statements.length, directionCounts, designCounts, pronouns, examples };
}
