/**
 * Returns a dynamic list of selectable years from `startYear` up to `currentYear + futureOffset`.
 */
export function getSelectableYears(startYear = 2024, futureOffset = 2): number[] {
  const endYear = new Date().getFullYear() + futureOffset;
  const years: number[] = [];
  for (let year = startYear; year <= endYear; year++) {
    years.push(year);
  }
  return years;
}
