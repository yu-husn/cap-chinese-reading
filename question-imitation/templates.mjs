function compareExamples(first, second) {
  return Number(second.year) - Number(first.year) || first.number - second.number;
}

export function summarizeTemplates({ questions, difficultyBands, formats, modes, directions }) {
  const groups = new Map();
  let readingCount = 0;
  let pairedCount = 0;
  for (const [year, entries] of Object.entries(questions)) {
    for (const { number, direction, difficulty, materialPairs, wrongChoiceDesigns } of entries) {
      if (!direction) continue;
      readingCount++;
      if (!materialPairs.length) continue;
      pairedCount++;
      const designs = new Set(wrongChoiceDesigns.filter(Boolean));
      const pairs = new Map(materialPairs.map(pair => [pair.join('/'), pair]));
      for (const [format, mode] of pairs.values()) {
        const key = [difficulty, format, mode, direction].join('/');
        if (!groups.has(key)) {
          groups.set(key, { difficulty, format, mode, direction, count: 0, designsByCode: new Map() });
        }
        const group = groups.get(key);
        group.count++;
        for (const code of designs) {
          if (!group.designsByCode.has(code)) group.designsByCode.set(code, []);
          group.designsByCode.get(code).push({ year, number });
        }
      }
    }
  }

  const difficultyOrder = new Map(difficultyBands.map(([label, low]) => [label, low]));
  const formatOrder = new Map(formats.map(([key], index) => [key, index]));
  const modeOrder = new Map(modes.map(([key], index) => [key, index]));
  const directionOrder = new Map(directions.map(([key], index) => [key, index]));
  const templates = [...groups.values()]
    .sort((first, second) => second.count - first.count ||
      difficultyOrder.get(first.difficulty) - difficultyOrder.get(second.difficulty) ||
      formatOrder.get(first.format) - formatOrder.get(second.format) ||
      modeOrder.get(first.mode) - modeOrder.get(second.mode) ||
      directionOrder.get(first.direction) - directionOrder.get(second.direction))
    .slice(0, 10)
    .map(({ designsByCode, ...group }) => ({
      ...group,
      designs: [...designsByCode]
        .sort(([firstCode, first], [secondCode, second]) => second.length - first.length || Number(firstCode) - Number(secondCode))
        .slice(0, 3)
        .map(([code, examples]) => ({ code, examples: examples.sort(compareExamples) })),
    }));
  return { readingCount, pairedCount, templates };
}
