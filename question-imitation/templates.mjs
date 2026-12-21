function compareExamples(first, second) {
  return Number(second.year) - Number(first.year) || first.number - second.number;
}

export function summarizeTemplates(questions) {
  const groups = new Map();
  let readingCount = 0;
  let pairedCount = 0;
  let completeCount = 0;
  for (const [year, entries] of Object.entries(questions)) {
    for (const { number, direction, difficulty, materialPairs, wrongChoiceDesigns } of entries) {
      if (!direction) continue;
      readingCount++;
      if (!materialPairs.length) continue;
      pairedCount++;
      const distinct = wrongChoiceDesigns.every(Boolean) && new Set(wrongChoiceDesigns).size === 3;
      if (distinct) completeCount++;
      const pairs = new Map(materialPairs.map(pair => [pair.join('/'), pair]));
      for (const [format, mode] of pairs.values()) {
        const key = [difficulty, format, mode, direction].join('/');
        if (!groups.has(key)) {
          groups.set(key, { difficulty, format, mode, direction, count: 0, eligible: 0, variants: new Map(), typeCounts: new Map() });
        }
        const group = groups.get(key);
        group.count++;
        if (!distinct) continue;
        group.eligible++;
        const designs = [...wrongChoiceDesigns].sort((first, second) => Number(first) - Number(second));
        const variantKey = designs.join('/');
        if (!group.variants.has(variantKey)) group.variants.set(variantKey, { designs, examples: [] });
        group.variants.get(variantKey).examples.push({ year, number });
        for (const design of designs) group.typeCounts.set(design, (group.typeCounts.get(design) ?? 0) + 1);
      }
    }
  }

  let recurringCombinations = 0;
  let maxExactCount = 0;
  const templates = [];
  for (const { variants, typeCounts, ...group } of groups.values()) {
    if (!variants.size) continue;
    const candidates = [...variants.values()];
    for (const candidate of candidates) {
      candidate.examples.sort(compareExamples);
      candidate.typeFrequency = candidate.designs.reduce((sum, design) => sum + typeCounts.get(design), 0);
      maxExactCount = Math.max(maxExactCount, candidate.examples.length);
      if (candidate.examples.length > 1) recurringCombinations++;
    }
    candidates.sort((first, second) => second.examples.length - first.examples.length ||
      second.typeFrequency - first.typeFrequency || compareExamples(first.examples[0], second.examples[0]));
    const { designs, examples } = candidates[0];
    templates.push({ ...group, designs, examples });
  }
  templates.sort((first, second) => second.count - first.count || second.eligible - first.eligible ||
    second.examples.length - first.examples.length || compareExamples(first.examples[0], second.examples[0]));
  return { readingCount, pairedCount, completeCount, recurringCombinations, maxExactCount, templates: templates.slice(0, 10) };
}
