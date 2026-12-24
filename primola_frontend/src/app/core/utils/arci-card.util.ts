/**
 * ARCI social year runs from October 1 to September 30 (e.g. '2026/2027').
 */
export function getCurrentArciSocialYear(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = date.getMonth() + 1; // 1..12
  const startYear = month >= 10 ? year : year - 1;
  return `${startYear}/${startYear + 1}`;
}

/**
 * Always resolves an ARCI social year ('YYYY/YYYY+1') to its fixed expiry date 'YYYY-09-30'.
 */
export function getArciExpiryDate(socialYear: string): string {
  const match = /^(\d{4})\/(\d{4})$/.exec(String(socialYear || '').trim());
  if (match) {
    return `${match[2]}-09-30`;
  }
  const current = getCurrentArciSocialYear();
  const endYear = current.split('/')[1];
  return `${endYear}-09-30`;
}

/**
 * Returns selectable ARCI social year strings centered around the current social year.
 */
export function getSelectableArciYears(
  pastOffset = 2,
  futureOffset = 2,
  referenceDate: Date = new Date()
): string[] {
  const currentStart = Number(getCurrentArciSocialYear(referenceDate).split('/')[0]);
  const years: string[] = [];
  for (let y = currentStart - pastOffset; y <= currentStart + futureOffset; y++) {
    years.push(`${y}/${y + 1}`);
  }
  return years;
}
