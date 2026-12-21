export function normalizeStudySearch(value) {
  return String(value).normalize('NFKC').toLowerCase()
    .replace(/[\s\uE000\uE001]+/g, '').replaceAll('歐陽脩', '歐陽修');
}
