export const gradeNames = { 7: '七年級', 8: '八年級', 9: '九年級' };

export function gradeForUnit(unit) {
  return unit ? String(6 + Math.ceil(unit.book / 2)) : '';
}

export const rateBands = {
  easy: value => value >= 70,
  medium: value => value >= 50 && value < 70,
  hard: value => value < 50,
};
