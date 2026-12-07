/**
 * Quirri is India-only (Phase 1 B2B).
 * Country is always IN; phones default to +91; pincode is 6 digits.
 */
export const INDIA_COUNTRY = {
  code: 'IN',
  name: 'India',
  phonePrefix: '+91',
  pincodeLength: 6,
};

/** @type {{ code: string, name: string }[]} */
export const INDIA_STATES = [
  { code: 'AN', name: 'Andaman and Nicobar Islands' },
  { code: 'AP', name: 'Andhra Pradesh' },
  { code: 'AR', name: 'Arunachal Pradesh' },
  { code: 'AS', name: 'Assam' },
  { code: 'BR', name: 'Bihar' },
  { code: 'CH', name: 'Chandigarh' },
  { code: 'CG', name: 'Chhattisgarh' },
  { code: 'DH', name: 'Dadra and Nagar Haveli and Daman and Diu' },
  { code: 'DL', name: 'Delhi' },
  { code: 'GA', name: 'Goa' },
  { code: 'GJ', name: 'Gujarat' },
  { code: 'HR', name: 'Haryana' },
  { code: 'HP', name: 'Himachal Pradesh' },
  { code: 'JK', name: 'Jammu and Kashmir' },
  { code: 'JH', name: 'Jharkhand' },
  { code: 'KA', name: 'Karnataka' },
  { code: 'KL', name: 'Kerala' },
  { code: 'LA', name: 'Ladakh' },
  { code: 'LD', name: 'Lakshadweep' },
  { code: 'MP', name: 'Madhya Pradesh' },
  { code: 'MH', name: 'Maharashtra' },
  { code: 'MN', name: 'Manipur' },
  { code: 'ML', name: 'Meghalaya' },
  { code: 'MZ', name: 'Mizoram' },
  { code: 'NL', name: 'Nagaland' },
  { code: 'OD', name: 'Odisha' },
  { code: 'PY', name: 'Puducherry' },
  { code: 'PB', name: 'Punjab' },
  { code: 'RJ', name: 'Rajasthan' },
  { code: 'SK', name: 'Sikkim' },
  { code: 'TN', name: 'Tamil Nadu' },
  { code: 'TS', name: 'Telangana' },
  { code: 'TR', name: 'Tripura' },
  { code: 'UP', name: 'Uttar Pradesh' },
  { code: 'UK', name: 'Uttarakhand' },
  { code: 'WB', name: 'West Bengal' },
];

/**
 * PIN prefix blocks per state/UT (2–3 digits). Mirrors BE
 * `app/services/india_location.py` STATE_PIN_PREFIXES so FE and API agree (D-04).
 * Generous where blocks are shared or exclaves exist — rejects plainly wrong pairs.
 *
 * @type {Record<string, string[]>}
 */
export const STATE_PIN_PREFIXES = {
  'Andaman and Nicobar Islands': ['744'],
  'Andhra Pradesh': ['507', '51', '52', '53'],
  'Arunachal Pradesh': ['790', '791', '792'],
  Assam: ['78'],
  Bihar: ['80', '81', '82', '83', '84', '85'],
  Chandigarh: ['16'],
  Chhattisgarh: ['49'],
  'Dadra and Nagar Haveli and Daman and Diu': ['36', '39'],
  Delhi: ['11'],
  Goa: ['403'],
  Gujarat: ['36', '37', '38', '39'],
  Haryana: ['12', '13'],
  'Himachal Pradesh': ['17'],
  'Jammu and Kashmir': ['18', '19'],
  Jharkhand: ['81', '82', '83'],
  Karnataka: ['56', '57', '58', '59'],
  Kerala: ['67', '68', '69'],
  Ladakh: ['194'],
  Lakshadweep: ['682'],
  'Madhya Pradesh': ['45', '46', '47', '48'],
  Maharashtra: ['40', '41', '42', '43', '44'],
  Manipur: ['795'],
  Meghalaya: ['793', '794'],
  Mizoram: ['796'],
  Nagaland: ['797', '798'],
  Odisha: ['75', '76', '77'],
  Puducherry: ['533', '605', '607', '609', '673'],
  Punjab: ['14', '15', '16'],
  Rajasthan: ['30', '31', '32', '33', '34'],
  Sikkim: ['737'],
  'Tamil Nadu': ['60', '61', '62', '63', '64'],
  Telangana: ['50'],
  Tripura: ['799'],
  'Uttar Pradesh': ['20', '21', '22', '23', '24', '25', '26', '27', '28'],
  Uttarakhand: ['24', '26'],
  'West Bengal': ['70', '71', '72', '73', '74'],
};

/**
 * First digit of PIN per state — coarse fallback; prefer STATE_PIN_PREFIXES.
 * @type {Record<string, string[]>}
 */
export const STATE_PINCODE_FIRST_DIGITS = Object.fromEntries(
  Object.entries(STATE_PIN_PREFIXES).map(([state, prefixes]) => [
    state,
    [...new Set(prefixes.map((p) => p[0]))],
  ]),
);

/** True when pincode falls in one of the state's PIN prefix blocks. */
export function pincodeMatchesState(state, pincode) {
  const prefixes = STATE_PIN_PREFIXES[state];
  if (!prefixes?.length) return false;
  const pin = String(pincode ?? '');
  return prefixes.some((prefix) => pin.startsWith(prefix));
}
