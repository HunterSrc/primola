/**
 * ARCI Card utility enforcing the social year (Oct 1 – Sep 30).
 * Every ARCI card expires on YYYY-09-30.
 */

const formatDateStr = (val) => {
  if (val === undefined) return undefined;
  if (val === null || val === '') return null;
  if (typeof val === 'string') return val.slice(0, 10);
  if (val instanceof Date) return val.toISOString().slice(0, 10);
  return String(val).slice(0, 10);
};

const parseReferenceParts = (referenceDate) => {
  const refStr = formatDateStr(referenceDate) || new Date().toISOString().slice(0, 10);
  const [year, month, day] = refStr.split('-').map(Number);
  return { refStr, year, month, day };
};

/**
 * Compute social year string 'YYYY/YYYY+1' and expiry 'YYYY+1-09-30' from a reference date.
 * Social year runs Oct 1 (month >= 10) through Sep 30 (month <= 9).
 */
const resolveSocialYearFromDate = (referenceDate) => {
  const { year, month } = parseReferenceParts(referenceDate);
  const startYear = month >= 10 ? year : year - 1;
  const endYear = startYear + 1;
  return {
    anno_tessera_arci: `${startYear}/${endYear}`,
    data_scadenza_tessera: `${endYear}-09-30`
  };
};

/**
 * Compute card_status and days_to_expiry relative to referenceDate (default today UTC).
 */
const computeCardStatus = (possiedeTessera, dataScadenzaTessera, referenceDate) => {
  const hasCard = Boolean(possiedeTessera);
  const expiryStr = formatDateStr(dataScadenzaTessera);

  if (!hasCard) {
    return { card_status: 'NESSUNA_TESSERA', days_to_expiry: null };
  }

  if (!expiryStr) {
    return { card_status: 'VALIDA', days_to_expiry: null };
  }

  const { refStr } = parseReferenceParts(referenceDate);
  const [ty, tm, td] = refStr.split('-').map(Number);
  const [ey, em, ed] = expiryStr.split('-').map(Number);
  const todayUtc = Date.UTC(ty, tm - 1, td);
  const expiryUtc = Date.UTC(ey, em - 1, ed);
  const daysToExpiry = Math.round((expiryUtc - todayUtc) / 86400000);

  let cardStatus = 'VALIDA';
  if (daysToExpiry < 0) {
    cardStatus = 'SCADUTA';
  } else if (daysToExpiry <= 30) {
    cardStatus = 'IN_SCADENZA';
  }

  return { card_status: cardStatus, days_to_expiry: daysToExpiry };
};

/**
 * Resolve ARCI card fields enforcing YYYY-09-30 expiry.
 * Any custom expiry date passed in is ignored and overwritten.
 */
const resolveArciCard = ({ possiede_tessera, anno_tessera_arci, referenceDate } = {}) => {
  const hasCard = Boolean(possiede_tessera);
  if (!hasCard) {
    return {
      possiede_tessera: false,
      anno_tessera_arci: '',
      data_scadenza_tessera: null,
      card_status: 'NESSUNA_TESSERA',
      days_to_expiry: null
    };
  }

  let resolvedYear = '';
  let resolvedExpiry = null;

  const trimmedYear = typeof anno_tessera_arci === 'string' ? anno_tessera_arci.trim() : '';
  const match = trimmedYear.match(/^(\d{4})\/(\d{4})$/);
  if (match) {
    const startYear = parseInt(match[1], 10);
    const endYear = parseInt(match[2], 10);
    if (endYear === startYear + 1) {
      resolvedYear = `${startYear}/${endYear}`;
      resolvedExpiry = `${endYear}-09-30`;
    }
  }

  if (!resolvedExpiry) {
    const fromDate = resolveSocialYearFromDate(referenceDate);
    resolvedYear = fromDate.anno_tessera_arci;
    resolvedExpiry = fromDate.data_scadenza_tessera;
  }

  const { card_status, days_to_expiry } = computeCardStatus(true, resolvedExpiry, referenceDate);

  return {
    possiede_tessera: true,
    anno_tessera_arci: resolvedYear,
    data_scadenza_tessera: resolvedExpiry,
    card_status,
    days_to_expiry
  };
};

module.exports = {
  formatDateStr,
  resolveSocialYearFromDate,
  computeCardStatus,
  resolveArciCard
};
