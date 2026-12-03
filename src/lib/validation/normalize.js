/**
 * Shared string normalization for form fields.
 * Keep UI and Zod schemas aligned — normalize before validate/submit.
 */

export function trimValue(value) {
  return String(value ?? '').trim();
}

export function collapseSpaces(value) {
  return trimValue(value).replace(/\s+/g, ' ');
}

export function normalizeEmail(value) {
  return trimValue(value).toLowerCase();
}

/** Keep leading + and digits only. */
export function normalizePhone(value) {
  const raw = String(value ?? '').trim();
  if (!raw) return '';
  const hasPlus = raw.startsWith('+');
  const digits = raw.replace(/\D/g, '');
  return hasPlus ? `+${digits}` : digits;
}

/**
 * Display an Indian mobile as "+91 89397 37644" (other country codes stay "+<digits>").
 * Spaces are display-only; normalizePhone strips them before saving.
 */
export function formatIndianPhone(value) {
  const raw = String(value ?? '').trim();
  if (!raw) return '';
  const digits = raw.replace(/\D/g, '');
  const indian = !raw.startsWith('+') || digits.startsWith('91');
  if (!indian) return `+${digits}`;
  // No silent truncation: extra digits stay visible so the schema can flag them.
  const local = raw.startsWith('+') || digits.length > 10 ? digits.replace(/^91/, '') : digits;
  if (!local) return '+91';
  return `+91 ${local.slice(0, 5)}${local.length > 5 ? ` ${local.slice(5)}` : ''}`;
}

const MINOR_WORDS = new Set(['of', 'and', 'the', 'for', 'in', 'at', 'to']);

/**
 * D-19: trim, collapse spaces and capitalise every word typed all in lower case. A word that already
 * has a capital (PSNA, McDonald) stays as typed. Same rule as backend app/utils/proper_names.py.
 */
export function toProperCase(value, { minorWords = false } = {}) {
  return collapseSpaces(value).split(' ').map((word, i) => {
    if (word !== word.toLowerCase() || (minorWords && i && MINOR_WORDS.has(word))) return word;
    return word
      .replace(/^(\p{L})(['’])(\p{L})(?=\p{L})/u, (_, a, b, c) => a.toUpperCase() + b + c.toUpperCase())
      .replace(/(^|[-.(&/])(\p{L})/gu, (_, a, b) => a + b.toUpperCase());
  }).join(' ');
}

export function normalizeCode(value) {
  return trimValue(value).toUpperCase().replace(/\s+/g, '');
}

export function normalizeSearch(value) {
  return collapseSpaces(value);
}
