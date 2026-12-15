import { z } from 'zod';

// Production CSP has no 'unsafe-eval'. zod's JIT probe (Function('')) is blocked there and Firefox
// logs it as a console error, so run zod jitless: same results, no eval attempt (XB-010).
z.config({ jitless: true });
import {
  collapseSpaces,
  normalizeCode,
  normalizeEmail,
  normalizePhone,
  normalizeSearch,
  formatIndianPhone,
  toProperCase,
  trimValue,
} from './normalize';
import { nameProblem } from './names';

/**
 * Field Rules Catalog — single source of truth for charset, length, messages.
 * Compose page schemas from these helpers; do not invent regex in page files.
 *
 * Quirri §34: errors must be calm, specific, and actionable.
 */

// \p{M}: vowel signs of Indian scripts. Without them "அருண்" loses its signs while typing.
const PERSON_NAME_RE = /^[\p{L}][\p{L}\p{M}\s.'’\u200c\u200d-]*$/u;
const INSTITUTION_NAME_RE = /^[\p{L}\d][\p{L}\p{M}\d\s&.,()\-’']*$/u;
// Characters no institution / department / programme / subject / chapter name may hold (names.js has the rules).
const ENTITY_NAME_STRIP = /[^\p{L}\p{M}0-9\s.,'’&()\-:/+#‌‍]/gu;
const PLACE_NAME_RE = /^[\p{L}][\p{L}\p{M}\s.'’-]*$/u;
const CODE_RE = /^[A-Za-z0-9_-]+$/;
const ADDRESS_RE = /^[\p{L}\d\s&.,#/\-()'’]+$/u;

function requiredString(message) {
  return z.string({ error: message }).transform(collapseSpaces);
}

/**
 * @typedef {object} FieldRule
 * @property {string} id
 * @property {string} labelHint
 * @property {number} [min]
 * @property {number} max
 * @property {RegExp} [pattern]
 * @property {string} [inputMode]
 * @property {string} [autoComplete]
 * @property {string} [type] HTML input type
 * @property {(incoming: string, current: string) => string} [filter]
 */

/** @type {Record<string, FieldRule>} */
export const FIELD_RULES = {
  personName: {
    id: 'personName',
    labelHint: 'Letters, spaces, and .\'- only',
    min: 1,
    max: 80,
    pattern: PERSON_NAME_RE,
    inputMode: 'text',
    autoComplete: 'name',
    type: 'text',
    filter: (incoming) => incoming.replace(/[^\p{L}\p{M}\s.'’\u200c\u200d-]/gu, ''),
    format: (value) => toProperCase(value),
  },
  // D-46..D-51, D-60: names of institutions and of the academic structure. The input leaves out only what no
  // name may hold; what this kind of name may not hold (digits in a college name, "/" in a programme) stays
  // in the field with the rule's message, so a pasted "hbfe6458475" is refused instead of saved as "Hbfe".
  institutionName: {
    id: 'institutionName',
    labelHint: "Letters, spaces and . , ' & ( ) -",
    min: 2,
    max: 160,
    inputMode: 'text',
    autoComplete: 'organization',
    type: 'text',
    filter: (incoming) => incoming.replace(ENTITY_NAME_STRIP, ''),
    format: (value) => toProperCase(value, { minorWords: true }),
  },
  departmentName: {
    id: 'departmentName',
    labelHint: "Letters, spaces and . , ' & ( ) -",
    min: 2,
    max: 160,
    inputMode: 'text',
    autoComplete: 'off',
    type: 'text',
    filter: (incoming) => incoming.replace(ENTITY_NAME_STRIP, ''),
  },
  programmeName: {
    id: 'programmeName',
    labelHint: "Letters, numbers, spaces and . , ' & ( ) -",
    min: 2,
    max: 160,
    inputMode: 'text',
    autoComplete: 'off',
    type: 'text',
    filter: (incoming) => incoming.replace(ENTITY_NAME_STRIP, ''),
  },
  subjectName: {
    id: 'subjectName',
    labelHint: "Letters, numbers, spaces and . , ' & ( ) - : / + #",
    min: 2,
    max: 160,
    inputMode: 'text',
    autoComplete: 'off',
    type: 'text',
    filter: (incoming) => incoming.replace(ENTITY_NAME_STRIP, ''),
  },
  placeName: {
    id: 'placeName',
    labelHint: 'City or place name',
    min: 2,
    max: 80,
    pattern: PLACE_NAME_RE,
    inputMode: 'text',
    autoComplete: 'address-level2',
    type: 'text',
    filter: (incoming) => incoming.replace(/[^\p{L}\p{M}\s.'’-]/gu, ''),
    format: (value) => toProperCase(value),
  },
  /** Indian PIN — always 6 digits; country is India-only. */
  pincode: {
    id: 'pincode',
    labelHint: '6-digit Indian pincode',
    min: 6,
    max: 6,
    pattern: /^\d{6}$/,
    inputMode: 'numeric',
    autoComplete: 'postal-code',
    type: 'text',
    filter: (incoming) => String(incoming ?? '').replace(/\D/g, '').slice(0, 6),
  },
  /** D-26: the 6-digit code mailed to a new address (POST /auth/me/email/confirm). */
  verificationCode: {
    id: 'verificationCode',
    labelHint: '6-digit code from the email',
    min: 6,
    max: 6,
    pattern: /^\d{6}$/,
    inputMode: 'numeric',
    autoComplete: 'one-time-code',
    type: 'text',
    filter: (incoming) => String(incoming ?? '').replace(/\D/g, '').slice(0, 6),
  },
  code: {
    id: 'code',
    labelHint: 'Letters, numbers, underscore, hyphen',
    min: 2,
    max: 32,
    pattern: CODE_RE,
    inputMode: 'text',
    autoComplete: 'off',
    type: 'text',
    filter: (incoming) => incoming.replace(/[^A-Za-z0-9_-]/g, '').toUpperCase(),
  },
  subjectCode: {
    id: 'code',
    labelHint: 'Letters, numbers, spaces and . _ / -',
    min: 2,
    max: 30,
    pattern: /^[A-Za-z0-9][A-Za-z0-9 ._/-]{1,29}$/,
    inputMode: 'text',
    autoComplete: 'off',
    type: 'text',
    filter: (incoming) => incoming.replace(/[^A-Za-z0-9 ._/-]/g, '').toUpperCase(),
  },
  email: {
    id: 'email',
    labelHint: 'Work or institutional email',
    min: 5,
    max: 254,
    inputMode: 'email',
    autoComplete: 'email',
    type: 'email',
    filter: (incoming) => incoming.replace(/\s/g, '').toLowerCase(),
  },
  phone: {
    id: 'phone',
    labelHint: 'Indian mobile; defaults to +91',
    min: 10,
    max: 20, // matches backend phone_number max_length; formatted "+91 98765 43210" is 15
    inputMode: 'tel',
    autoComplete: 'tel',
    type: 'tel',
    // Shown as "+91 89397 37644"; normalizePhone removes the spaces before saving.
    filter: (incoming) => {
      let next = String(incoming ?? '');
      // D-05: typing/pasting "+91 …" into a field that already shows "+91" gives
      // "+91+91 …" — keep only what follows the last "+" so the code isn't doubled.
      const lastPlus = next.lastIndexOf('+');
      if (lastPlus > 0) {
        // D-31: typing or pasting in front of the prefilled "+91" gives "9+91": the new digits are
        // the number, the "+91" after them is only the prefix.
        const before = next.slice(0, lastPlus).replace(/\D/g, '').replace(/^91$/, '');
        const onlyPrefix = /^\+\D*(9\D*1?)?\D*$/.test(next.slice(lastPlus));
        next = onlyPrefix && before ? before : next.slice(lastPlus);
      }
      if (next.trim() === '' || next === '+' || next === '+9') return '+91';
      if (!next.startsWith('+')) {
        // D-31: also strip a leading "0" before "91" (old-style "091…" format).
        // "0091…" too, and the trunk "0" of "098765 43210".
        const digits = next.replace(/\D/g, '').replace(/^0+/, '').replace(/^91(?=\d{10}$)/, '');
        return formatIndianPhone(`+91${digits}`);
      }
      // After "+91": a trunk "0" / "00" is dropped, and so is a repeated "91" in front of a full
      // 10-digit number. Never earlier: "+91 91234 56789" plus one digit too many must show as an
      // error, not turn into another number.
      let digits = next.replace(/\D/g, '').replace(/^910+/, '91');
      while (/^9191\d{10}/.test(digits)) digits = digits.slice(2);
      if (digits.startsWith('91')) return formatIndianPhone(`+${digits}`);
      return `+${digits}`.slice(0, 20);
    },
  },
  password: {
    id: 'password',
    labelHint: 'At least 8 characters with upper- and lowercase letters and a number',
    min: 8,
    max: 72,
    inputMode: 'text',
    autoComplete: 'new-password',
    type: 'password',
  },
  address: {
    id: 'address',
    labelHint: 'Street or campus address',
    min: 0,
    max: 240,
    pattern: ADDRESS_RE,
    inputMode: 'text',
    autoComplete: 'street-address',
    type: 'text',
    filter: (incoming) => incoming.replace(/[^\p{L}\d\s&.,#/\-()'’]/gu, ''),
  },
  search: {
    id: 'search',
    labelHint: 'Search',
    min: 0,
    max: 120,
    inputMode: 'search',
    autoComplete: 'off',
    type: 'search',
  },
  url: {
    id: 'url',
    labelHint: 'https://…',
    min: 0,
    max: 2048,
    inputMode: 'url',
    autoComplete: 'url',
    type: 'url',
  },
  academicLabel: {
    id: 'academicLabel',
    labelHint: 'Department, program, subject, or chapter title',
    min: 2,
    max: 160,
    pattern: INSTITUTION_NAME_RE,
    inputMode: 'text',
    autoComplete: 'off',
    type: 'text',
    filter: (incoming) => incoming.replace(/[^\p{L}\d\s&.,()\-’']/gu, ''),
  },
  /** Lesson-plan / slide copy (narration, bullet lists) — long free text */
  lessonText: {
    id: 'lessonText',
    labelHint: 'Lesson narration or slide points',
    min: 0,
    max: 4000,
    inputMode: 'text',
    autoComplete: 'off',
    type: 'text',
    filter: (incoming) => String(incoming ?? '').slice(0, 4000),
  },
  /**
   * Voice Q&A type-instead question. Unicode on purpose (Tamil IME, Tanglish).
   * Length only — do not restrict to ASCII.
   */
  voiceQuestion: {
    id: 'voiceQuestion',
    labelHint: 'English, Tamil or Tanglish',
    min: 1,
    max: 500,
    inputMode: 'text',
    autoComplete: 'off',
    type: 'text',
    filter: (incoming) => String(incoming ?? '').slice(0, 500),
  },
  /** MCQ stem — unicode, 3–1000 chars (backend check_question). */
  mcqQuestion: {
    id: 'mcqQuestion',
    labelHint: 'Question text',
    min: 3,
    max: 1000,
    inputMode: 'text',
    autoComplete: 'off',
    type: 'text',
    filter: (incoming) => String(incoming ?? '').slice(0, 1000),
  },
  mcqOption: {
    id: 'mcqOption',
    labelHint: 'Answer option',
    min: 1,
    max: 500,
    inputMode: 'text',
    autoComplete: 'off',
    type: 'text',
    filter: (incoming) => String(incoming ?? '').slice(0, 500),
  },
  mcqExplanation: {
    id: 'mcqExplanation',
    labelHint: 'Explanation (optional)',
    min: 0,
    max: 1000,
    inputMode: 'text',
    autoComplete: 'off',
    type: 'text',
    filter: (incoming) => String(incoming ?? '').slice(0, 1000),
  },
  /** Staff reason when resetting a student quiz attempt. */
  resetReason: {
    id: 'resetReason',
    labelHint: 'Why you are resetting this attempt',
    min: 0,
    max: 300,
    inputMode: 'text',
    autoComplete: 'off',
    type: 'text',
    filter: (incoming) => String(incoming ?? '').slice(0, 300),
  },
  /** Student-chosen conversation name; empty resets to the automatic title. */
  conversationTitle: {
    id: 'conversationTitle',
    labelHint: 'Up to 120 characters',
    min: 0,
    max: 120,
    inputMode: 'text',
    autoComplete: 'off',
    type: 'text',
    filter: (incoming) => String(incoming ?? '').slice(0, 120),
  },
  positiveInt: {
    id: 'positiveInt',
    labelHint: 'Whole number greater than zero',
    min: 1,
    max: 9,
    inputMode: 'numeric',
    autoComplete: 'off',
    type: 'text',
    filter: (incoming) => incoming.replace(/\D/g, '').slice(0, 9),
  },
};

export function getFieldRule(fieldType) {
  const rule = FIELD_RULES[fieldType];
  if (!rule) {
    throw new Error(`Unknown field type "${fieldType}". Use a key from FIELD_RULES.`);
  }
  return rule;
}

export function personNameField(label = 'Name', { required = true } = {}) {
  const rule = FIELD_RULES.personName;
  const validName = z
    .string()
    .min(rule.min, `${label} is required`)
    .max(rule.max, `${label} must be ${rule.max} characters or fewer`)
    .regex(rule.pattern, `Enter a valid ${label.toLowerCase()} using letters only`);

  if (!required) {
    return z
      .string()
      .transform(collapseSpaces)
      .pipe(z.union([z.literal(''), validName]))
      .transform(rule.format);
  }

  return requiredString(`${label} is required`).pipe(validName).transform(rule.format);
}

const NAME_FIELD_TYPE = {
  university: 'institutionName',
  college: 'institutionName',
  department: 'departmentName',
  programme: 'programmeName',
  subject: 'subjectName',
  chapter: 'subjectName',
};

/**
 * Name of a university, college, department, programme, subject or chapter (D-46..D-51, D-60): the rules of
 * names.js, the same the API applies. Edit forms use editResolver, so an untouched older name stays editable.
 */
export function entityNameField(label, kind) {
  const rule = FIELD_RULES[NAME_FIELD_TYPE[kind]];
  const valid = z
    .string()
    .min(1, `${label} is required`)
    .max(rule.max, `${label} must be ${rule.max} characters or fewer`)
    .superRefine((value, ctx) => {
      const problem = nameProblem(value, kind, label);
      if (problem) ctx.addIssue({ code: 'custom', message: problem.message });
    });
  const field = requiredString(`${label} is required`).pipe(valid);
  return rule.format ? field.transform(rule.format) : field;
}

export function institutionNameField(label = 'Name', kind = /college/i.test(label) ? 'college' : 'university') {
  return entityNameField(label, kind);
}

export function placeNameField(label = 'Place', { required = false } = {}) {
  const rule = FIELD_RULES.placeName;
  if (!required) {
    return z
      .string()
      .transform(collapseSpaces)
      .pipe(
        z.union([
          z.literal(''),
          z
            .string()
            .min(1, `${label} is required`)
            .min(rule.min, `${label} must be at least ${rule.min} characters`)
            .max(rule.max, `${label} must be ${rule.max} characters or fewer`)
            .regex(rule.pattern, `Enter a valid ${label.toLowerCase()}`),
        ]),
      )
      .transform(rule.format);
  }
  return requiredString(`${label} is required`).pipe(
    z
      .string()
      .min(1, `${label} is required`)
      .min(rule.min, `${label} must be at least ${rule.min} characters`)
      .max(rule.max, `${label} must be ${rule.max} characters or fewer`)
      .regex(rule.pattern, `Enter a valid ${label.toLowerCase()}`),
  ).transform(rule.format);
}

/** D-26: the 6-digit code sent to a new e-mail address. */
export function verificationCodeField(label = 'Code') {
  const rule = FIELD_RULES.verificationCode;
  return z
    .string({ error: `Enter the ${label.toLowerCase()}` })
    .transform((v) => String(v ?? '').replace(/\D/g, ''))
    .pipe(z.string().min(1, `Enter the ${label.toLowerCase()}`).regex(rule.pattern, `Enter the ${rule.max}-digit ${label.toLowerCase()}`));
}

/** Indian 6-digit PIN. Country is always India in this product. */
export function pincodeField(label = 'Pincode', { required = false } = {}) {
  const rule = FIELD_RULES.pincode;
  const valid = z
    .string()
    .length(rule.max, `${label} must be ${rule.max} digits`)
    .regex(rule.pattern, `Enter a valid 6-digit Indian ${label.toLowerCase()}`);

  if (!required) {
    return z
      .string()
      .transform((v) => String(v ?? '').replace(/\D/g, '').slice(0, 6))
      .pipe(z.union([z.literal(''), valid]));
  }
  return z
    .string({ error: `${label} is required` })
    .transform((v) => String(v ?? '').replace(/\D/g, '').slice(0, 6))
    .pipe(valid);
}

export function codeField(label = 'Code', { required = true } = {}) {
  const rule = FIELD_RULES.code;
  const valid = z
    .string()
    .min(1, `${label} is required`)
    .min(rule.min, `${label} must be at least ${rule.min} characters`)
    .max(rule.max, `${label} must be ${rule.max} characters or fewer`)
    .regex(rule.pattern, `${label} may only contain letters, numbers, underscore, and hyphen`);

  if (!required) {
    return z
      .string()
      .transform(normalizeCode)
      .pipe(z.union([z.literal(''), valid]));
  }

  return z
    .string({ error: `${label} is required` })
    .transform(normalizeCode)
    .pipe(valid);
}

/** Official subject code (D-25): the same characters and length the API accepts. */
export function subjectCodeField(label = 'Subject code', { required = true } = {}) {
  const rule = FIELD_RULES.subjectCode;
  const valid = z
    .string()
    .min(1, `${label} is required`)
    .min(rule.min, `${label} must be at least ${rule.min} characters`)
    .max(rule.max, `${label} must be ${rule.max} characters or fewer`)
    .regex(rule.pattern, `${label} must start with a letter or number and use letters, numbers, spaces and . _ / - only`);
  return z
    .string({ error: `${label} is required` })
    .transform((v) => collapseSpaces(v).toUpperCase())
    .pipe(required ? valid : z.union([z.literal(''), valid]));
}

/** An ID the API assigns: shown, never typed or sent, so whatever an older record holds must not block the form. */
export const displayCodeField = z.string().nullish();

export function emailField(label = 'Email') {
  const rule = FIELD_RULES.email;
  return z
    .string({ error: `${label} is required` })
    .transform(normalizeEmail)
    .pipe(
      z
        .string()
        .min(1, `${label} is required`)
        .max(rule.max, `${label} is too long`)
        .email(`Enter a valid ${/address$/i.test(label) ? label.toLowerCase() : `${label.toLowerCase()} address`}`),
    );
}

/**
 * Indian mobile → "+91XXXXXXXXXX", or null when it isn't one.
 * Accepts an optional "+91" / "91" / "0" prefix (spaces, hyphens, brackets ignored),
 * then exactly 10 digits starting with 6–9 (same rule as the backend import).
 */
export function toIndianMobile(value) {
  const s = String(value ?? '').replace(/[\s\-().]/g, '');
  const m = /^(?:(?:\+|00|0)?91)?0?([6-9]\d{9})$/.exec(s);
  return m ? `+91${m[1]}` : null;
}

// D-31: clarify that the number must start with 6, 7, 8, or 9 so users who
// enter a valid-length number starting with 1–5 understand why it was rejected.
export const PHONE_RULE_MESSAGE = 'Enter a 10-digit Indian mobile number starting with 6, 7, 8, or 9';

export function phoneField(label = 'Phone', { required = true } = {}) {
  const toMobile = (v, ctx) => {
    const m = toIndianMobile(v);
    if (!m) {
      ctx.addIssue({ code: 'custom', message: PHONE_RULE_MESSAGE });
      return z.NEVER;
    }
    return m;
  };

  if (!required) {
    return z
      .string()
      // The input pre-fills "+91"; a bare country code means the optional field was left empty.
      .transform((v, ctx) => {
        const p = normalizePhone(v);
        if (p === '' || p === '+' || p === '+91') return '';
        return toMobile(p, ctx);
      });
  }
  return z
    .string({ error: `${label} is required` })
    .transform((v, ctx) => {
      const p = normalizePhone(v);
      if (p === '' || p === '+' || p === '+91') {
        ctx.addIssue({ code: 'custom', message: `${label} is required` });
        return z.NEVER;
      }
      return toMobile(p, ctx);
    });
}

export function passwordField(label = 'Password') {
  const rule = FIELD_RULES.password;
  return z
    .string({ error: `${label} is required` })
    .min(1, `${label} is required`)
    .max(rule.max, `${label} must be ${rule.max} characters or fewer`)
    // Mirrors the backend rule (8–72 chars, upper + lower + digit) with ONE
    // message, so the form never lists the rules piecemeal.
    .refine(
      (v) => v.length === 0 || v.length > rule.max || isStrongPassword(v),
      PASSWORD_RULE_MESSAGE,
    )
    // WIRE-12: the server also refuses common passwords ("Password1", "Welcome@123").
    // Shown only once the composition rule is met, so the person sees one message at a time.
    .refine(
      (v) => !isStrongPassword(v) || !isCommonPassword(v),
      COMMON_PASSWORD_MESSAGE,
    );
}

/** Same sentence as the backend (app/utils/security.py validate_password_strength). */
export const COMMON_PASSWORD_MESSAGE = 'Choose a password that is not commonly used.';

/*
 * Mirror of the backend's is_common_password (app/utils/security.py, PK-SEC-008). The backend list
 * is short, so this is the full list, not a subset. Keep both in step when either changes.
 */
const COMMON_BASE_WORDS = new Set([
  'password', 'passw0rd', 'p@ssword', 'p@ssw0rd', 'pass', 'passwd', 'welcome', 'welc0me',
  'qwerty', 'qwertyuiop', 'qwertyui', 'asdf', 'asdfgh', 'asdfghjkl', 'zxcvbn', 'zxcvbnm', 'qazwsx',
  'admin', 'administrator', 'root', 'superuser', 'letmein', 'iloveyou', 'love', 'monkey', 'dragon', 'sunshine',
  'football', 'cricket', 'baseball', 'princess', 'master', 'login', 'abc', 'abcd', 'abcdef', 'abcdefg',
  'changeme', 'secret', 'india', 'bharat', 'college', 'student', 'teacher', 'school', 'university', 'faculty',
  'summer', 'winter', 'spring', 'autumn', 'hello', 'test', 'testing', 'user', 'guest', 'default', 'shadow',
  'superman', 'batman', 'freedom', 'whatever', 'computer', 'internet', 'trustno', 'quirri',
]);

const KEYBOARD_RUNS = [
  '1234567890', '0987654321', 'qwertyuiop', 'poiuytrewq', 'asdfghjkl', 'lkjhgfdsa', 'zxcvbnm', 'mnbvcxz',
  'abcdefghijklmnopqrstuvwxyz', 'zyxwvutsrqponmlkjihgfedcba',
];

// Python's string.punctuation plus a space.
const SYMBOLS = '!"#$%&\'()*+,-./:;<=>?@[\\]^_`{|}~ ';
const DIGITS = '0123456789';

function stripChars(text, chars, { left = true, right = true } = {}) {
  let start = 0;
  let end = text.length;
  if (left) while (start < end && chars.includes(text[start])) start += 1;
  if (right) while (end > start && chars.includes(text[end - 1])) end -= 1;
  return text.slice(start, end);
}

function isRun(text) {
  if (text.length < 4) return false;
  if (new Set(text).size === 1) return true;
  return KEYBOARD_RUNS.some((run) => run.includes(text));
}

/** True for a common base word dressed up with case, numbers and a symbol, or a keyboard / number run. */
export function isCommonPassword(v) {
  const lowered = String(v ?? '').toLowerCase();
  const trimmed = stripChars(lowered, SYMBOLS);
  if (isRun(trimmed)) return true;
  const base = stripChars(stripChars(trimmed, DIGITS + SYMBOLS, { left: false }), DIGITS + SYMBOLS, { right: false });
  return COMMON_BASE_WORDS.has(base) || isRun(base);
}

/** The single helper/error text for new passwords. */
export const PASSWORD_RULE_MESSAGE =
  'Use at least 8 characters with upper- and lowercase letters and a number';

/** True when `v` meets the backend password policy (8–72, A-Z, a-z, 0-9). */
export function isStrongPassword(v) {
  const s = String(v ?? '');
  const { min, max } = FIELD_RULES.password;
  return s.length >= min && s.length <= max && /[A-Z]/.test(s) && /[a-z]/.test(s) && /[0-9]/.test(s);
}

export function addressField(label = 'Address', { required = false } = {}) {
  const rule = FIELD_RULES.address;
  if (!required) {
    return z
      .string()
      .transform(collapseSpaces)
      .pipe(
        z.union([
          z.literal(''),
          z
            .string()
            .max(rule.max, `${label} must be ${rule.max} characters or fewer`)
            .regex(rule.pattern, `Enter a valid ${label.toLowerCase()}`),
        ]),
      );
  }
  return requiredString(`${label} is required`).pipe(
    z
      .string()
      .min(2, `${label} is required`)
      .max(rule.max, `${label} must be ${rule.max} characters or fewer`)
      .regex(rule.pattern, `Enter a valid ${label.toLowerCase()}`),
  );
}

export function searchField() {
  const rule = FIELD_RULES.search;
  return z
    .string()
    .transform(normalizeSearch)
    .pipe(z.string().max(rule.max, `Search must be ${rule.max} characters or fewer`));
}

export function urlField(label = 'URL', { required = false } = {}) {
  const rule = FIELD_RULES.url;
  if (!required) {
    return z
      .string()
      .transform(trimValue)
      .pipe(
        z.union([
          z.literal(''),
          z.string().url(`Enter a valid ${label}`).max(rule.max),
        ]),
      );
  }
  return z
    .string({ error: `${label} is required` })
    .transform(trimValue)
    .pipe(z.string().url(`Enter a valid ${label}`).max(rule.max));
}

export function academicLabelField(label = 'Title', { required = true } = {}) {
  const rule = FIELD_RULES.academicLabel;
  const valid = z
    .string()
    .min(1, `${label} is required`)
    .min(rule.min, `${label} must be at least ${rule.min} characters`)
    .max(rule.max, `${label} must be ${rule.max} characters or fewer`)
    .regex(rule.pattern, `Enter a valid ${label.toLowerCase()}`);

  if (!required) {
    return z
      .string()
      .transform(collapseSpaces)
      .pipe(z.union([z.literal(''), valid]));
  }
  return requiredString(`${label} is required`)
    .pipe(z.string().min(1, `${label} is required`))
    .pipe(valid);
}

export function voiceQuestionField(label = 'Question') {
  const rule = FIELD_RULES.voiceQuestion;
  return z
    .string({ required_error: `Enter a ${label.toLowerCase()}` })
    .transform((v) => String(v ?? '').trim())
    .pipe(
      z
        .string()
        .min(1, `Enter a ${label.toLowerCase()}`)
        .max(rule.max, `Keep your ${label.toLowerCase()} to ${rule.max} characters or fewer`),
    );
}

export function mcqQuestionField(label = 'Question') {
  const rule = FIELD_RULES.mcqQuestion;
  return z
    .string({ error: `${label} is required` })
    .transform((v) => String(v ?? '').trim())
    .pipe(
      z
        .string()
        .min(1, `${label} is required`)
        .min(rule.min, 'The question is too short.')
        .max(rule.max, `Keep the ${label.toLowerCase()} to ${rule.max} characters or fewer`),
    );
}

export function mcqOptionField(label = 'Option', { required = true } = {}) {
  const rule = FIELD_RULES.mcqOption;
  const valid = z
    .string()
    .min(1, `${label} is required`)
    .max(rule.max, `Keep ${label} to ${rule.max} characters or fewer`);
  if (!required) {
    return z
      .string()
      .transform((v) => String(v ?? '').trim())
      .pipe(z.union([z.literal(''), valid]));
  }
  return z
    .string({ error: `${label} is required` })
    .transform((v) => String(v ?? '').trim())
    .pipe(valid);
}

export function mcqExplanationField(label = 'Explanation') {
  const rule = FIELD_RULES.mcqExplanation;
  return z
    .string()
    .transform((v) => String(v ?? '').trim())
    .pipe(z.string().max(rule.max, `Keep the ${label.toLowerCase()} to ${rule.max} characters or fewer`));
}

export function resetReasonField(label = 'Reason') {
  const rule = FIELD_RULES.resetReason;
  return z
    .string()
    .transform((v) => String(v ?? '').trim())
    .pipe(z.string().max(rule.max, `Keep the ${label.toLowerCase()} to ${rule.max} characters or fewer`));
}

/** Empty string is valid — the API then restores the automatic name. */
export function conversationTitleField(label = 'Name') {
  const rule = FIELD_RULES.conversationTitle;
  return z
    .string()
    .transform((v) => String(v ?? '').trim())
    .pipe(
      z.string().max(rule.max, `Keep the ${label.toLowerCase()} to ${rule.max} characters or fewer`),
    );
}

export function positiveIntField(label = 'Number', { required = false, max = 999999, requiredMessage = '' } = {}) {
  return z
    .union([z.string(), z.number(), z.null(), z.undefined()])
    .transform((v) => {
      if (v == null || v === '') return '';
      return String(v).replace(/\D/g, '');
    })
    .superRefine((digits, ctx) => {
      if (!digits) {
        if (required) {
          ctx.addIssue({ code: 'custom', message: requiredMessage || `${label} is required` });
        }
        return;
      }
      const n = Number(digits);
      if (!Number.isFinite(n) || n < 1 || n > max) {
        ctx.addIssue({
          code: 'custom',
          message: `Enter a ${label.toLowerCase()} between 1 and ${max.toLocaleString('en-IN')}`,
        });
      }
    })
    .transform((digits) => (digits ? Number(digits) : null));
}

/** Characters of `value` the field does not accept (D-19: shown to the user, never removed silently). */
export function rejectedCharacters(fieldType, value) {
  const { filter } = getFieldRule(fieldType);
  if (!filter) return [];
  return [...new Set(Array.from(String(value ?? '')).filter((ch) => ch.trim() && !filter(ch)))];
}

/** Apply catalog filter for controlled inputs (keystroke / paste). */
export function applyFieldFilter(fieldType, nextValue, currentValue = '') {
  const rule = getFieldRule(fieldType);
  const raw = String(nextValue ?? '');
  if (!rule.filter) {
    return raw.slice(0, rule.max);
  }
  const filtered = rule.filter(raw, currentValue);
  // D-05: phone must not silently truncate — Zod reports extra / invalid digits.
  if (fieldType === 'phone') return filtered;
  return filtered.slice(0, rule.max);
}
