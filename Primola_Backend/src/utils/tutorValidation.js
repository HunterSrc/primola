const PLACEHOLDER_VALUES = new Set([
  '',
  'n/d',
  'nd',
  'nn',
  'nessun tutore',
  'sconosciuto',
  'sconosciuta',
  '-',
  '--'
]);

const isPlaceholderValue = (val) => {
  if (typeof val !== 'string') return true;
  const normalized = val.trim().toLowerCase();
  if (PLACEHOLDER_VALUES.has(normalized)) return true;
  if (normalized === 'madre' || normalized.startsWith('madre ')) return true;
  return false;
};

/**
 * Validate a tutor object (supports both API camel/snake payload keys and DB Italian column names).
 * Rejects empty strings, placeholders ('n/d', 'nn', 'nessun tutore', 'sconosciuto', 'madre ...', '-'),
 * or phones with fewer than 6 digits.
 */
const isValidTutor = (tutor) => {
  if (!tutor || typeof tutor !== 'object') return false;

  const firstName = tutor.first_name !== undefined ? tutor.first_name : tutor.nome;
  const lastName = tutor.last_name !== undefined ? tutor.last_name : tutor.cognome;
  const phone = tutor.phone !== undefined ? tutor.phone : tutor.telefono;

  if (isPlaceholderValue(firstName)) return false;
  if (isPlaceholderValue(lastName)) return false;
  if (isPlaceholderValue(phone)) return false;

  const digitsCount = String(phone).replace(/\D/g, '').length;
  if (digitsCount < 6) return false;

  return true;
};

module.exports = {
  isValidTutor,
  isPlaceholderValue
};
