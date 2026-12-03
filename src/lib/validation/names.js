/**
 * Names of universities, colleges, departments, programmes, subjects and chapters (D-46..D-51, D-60).
 *
 * "hbfe6458475", "f7u5675878)(&" or "8749809)((&" are not names. A name here has letters (any script), only the
 * punctuation its kind uses, balanced brackets, no clump of symbols and no word that hides a long number.
 * The API applies the same rules (app/utils/entity_names.py); both test the one case list in nameCases.json.
 *
 * Rules, in the order they are checked (the first one broken is the message):
 *   chars    only letters, spaces and . , ' & ( ) - ; programmes also digits; subjects and chapters also digits : / + #
 *   letters  at least 2 letters
 *   start    starts with a letter, a digit or "("
 *   symbols  two symbols side by side only as "++", or a closing ) . , : after another one (C++, B.E.), never doubled
 *   brackets every "(" closed by a ")"
 *   end      does not end with & , - : / (
 *   mixed    a word mixing letters and digits holds at most 4 digits (2D, CS101, MA3151; not hbfe6458475)
 *   mostly   at least half of the characters (spaces aside) are letters or digits
 * Institutions and departments take no digits at all: a PIN belongs in the address, not in the name.
 * Edit forms check a name only when it changed, so a record saved before these rules can still be edited.
 */

const BASE = ".,'’&()-";
const EXTRA = ':/+#';
// A course code inside a programme / subject / chapter name: CS101, MA3151, CS8251, IT2024.
const MAX_WORD_DIGITS = 4;
const JOINERS = /[‌‍]/g; // zero-width (non-)joiner: part of how Indian scripts are written

/** kind -> label, digits allowed, extra punctuation allowed */
export const NAME_KINDS = {
  university: { label: 'University name', digits: false, extra: false },
  college: { label: 'College name', digits: false, extra: false },
  department: { label: 'Department name', digits: false, extra: false },
  programme: { label: 'Programme name', digits: true, extra: false },
  subject: { label: 'Subject name', digits: true, extra: true },
  chapter: { label: 'Chapter title', digits: true, extra: true },
};

const ALLOWED_TEXT = {
  'false,false': "letters, spaces and . , ' & ( ) -",
  'true,false': "letters, numbers, spaces and . , ' & ( ) -",
  'true,true': "letters, numbers, spaces and . , ' & ( ) - : / + #",
};
const NO_END = '&,-:/(';

const isLetter = (ch) => /^[\p{L}\p{M}]$/u.test(ch);
const isDigit = (ch) => ch >= '0' && ch <= '9';
const isSymbol = (ch) => !(isLetter(ch) || isDigit(ch) || ch === ' ');

function pairOk(a, b) {
  if (a === '+' && b === '+') return true;
  if (a !== b && "+#.'’".includes(a) && '),.:'.includes(b)) return true;
  return a === ')' && '.,:'.includes(b);
}

/**
 * @param {string} value
 * @param {keyof NAME_KINDS} kind
 * @param {string} [label] the field's own label, when it differs from the kind's
 * @returns {{ code: string, message: string } | null}
 */
export function nameProblem(value, kind, label = NAME_KINDS[kind].label) {
  const { digits, extra } = NAME_KINDS[kind];
  const lower = label.charAt(0).toLowerCase() + label.slice(1);
  const s = String(value ?? '').normalize('NFC').split(/\s+/).filter(Boolean).join(' ').replace(JOINERS, '');
  const chars = Array.from(s);
  const fail = (code, message) => ({ code, message });
  if (!chars.length) return fail('required', `${label} is required.`);

  const allowed = BASE + (extra ? EXTRA : '');
  const bad = [];
  chars.forEach((ch) => {
    if (isLetter(ch) || ch === ' ' || (digits && isDigit(ch)) || allowed.includes(ch)) return;
    const item = isDigit(ch) ? 'numbers' : `“${ch}”`;
    if (!bad.includes(item)) bad.push(item);
  });
  if (bad.length) {
    const shown = bad.slice(0, 6);
    const listed = shown.length > 1 ? `${shown.slice(0, -1).join(', ')} or ${shown[shown.length - 1]}` : shown[0];
    return fail('chars', `${label} can't contain ${listed}. Use ${ALLOWED_TEXT[`${digits},${extra}`]} only.`);
  }

  const letters = chars.filter(isLetter).length;
  if (letters < 2) return fail('letters', `${label} must contain letters, not only numbers or symbols.`);

  if (isSymbol(chars[0]) && chars[0] !== '(') return fail('start', `${label} must start with a letter or a number.`);

  for (let i = 0; i < chars.length;) {
    if (!isSymbol(chars[i])) { i += 1; continue; } // eslint-disable-line no-continue
    let j = i;
    while (j + 1 < chars.length && isSymbol(chars[j + 1])) j += 1;
    const run = chars.slice(i, j + 1);
    if (run.some((ch, k) => k < run.length - 1 && !pairOk(ch, run[k + 1]))) {
      return fail('symbols', `Remove the extra symbols “${run.join('')}” from the ${lower}.`);
    }
    i = j + 1;
  }

  let depth = 0;
  for (const ch of chars) {
    depth += (ch === '(') - (ch === ')');
    if (depth < 0) break;
  }
  if (depth !== 0) return fail('brackets', `Check the brackets in the ${lower}: every “(” needs a “)”.`);
  const last = chars[chars.length - 1];
  if (NO_END.includes(last)) return fail('end', `${label} can't end with “${last}”.`);

  let word = [];
  for (const ch of [...chars, ' ']) {
    if (isLetter(ch) || isDigit(ch)) { word.push(ch); continue; } // eslint-disable-line no-continue
    if (word.some(isLetter) && word.filter(isDigit).length > MAX_WORD_DIGITS) {
      return fail('mixed', `“${word.join('')}” mixes letters with a long number. Check the ${lower} for a typo.`);
    }
    word = [];
  }

  const alnum = chars.filter((ch) => isLetter(ch) || isDigit(ch)).length;
  if (alnum * 2 < chars.filter((ch) => ch !== ' ').length) return fail('mostly', `${label} must be mostly letters and numbers.`);
  return null;
}
