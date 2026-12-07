import { zodResolver } from '@hookform/resolvers/zod';

/**
 * Edit forms: a stored value that breaks a newer rule (digits in a name, an old phone format, an HOD
 * without a department, a load outside the programme, half a location) must not block editing
 * something else. Such a field is validated only once the user changed it - or another field of its
 * group, because those are one answer. A changed value always gets the full rule.
 */
const LOCATION = ['state', 'district', 'city', 'pincode'];
const LOAD = ['assigned_years', 'assigned_semesters', 'programme_id', 'department_id'];
const GROUPS = {
  ...Object.fromEntries(LOCATION.map((f) => [f, LOCATION])),
  assigned_years: LOAD,
  assigned_semesters: LOAD,
};
// Valid stand-ins: one invalid untouched field must not hide a cross-field error of a changed one.
const STAND_IN = { first_name: 'Aa', last_name: 'Aa', name: 'Aa', title: 'Aa', city: 'Aa', phone_number: '', phone: '', address: '', department_id: 'x' };

const text = (v) => (Array.isArray(v) ? v.join(', ') : String(v ?? ''));

/** True when the user changed this field, or a field it is validated together with. */
export function isTouched(field, values, original) {
  return (GROUPS[field] || [field]).some((f) => text(values?.[f]) !== text(original?.[f]));
}

/** @param getOriginal returns the values the form was loaded with (read on every validation) */
export function editResolver(schema, getOriginal) {
  const full = zodResolver(schema);
  return async (values, context, options) => {
    const first = await full(values, context, options);
    if (!Object.keys(first.errors).length) return first;
    const original = getOriginal() || {};
    const touchedOnly = (errors) => Object.fromEntries(
      Object.entries(errors).filter(([f]) => isTouched(f, values, original)),
    );
    const standIns = Object.fromEntries(
      Object.keys(first.errors).filter((f) => f in STAND_IN && !isTouched(f, values, original)).map((f) => [f, STAND_IN[f]]),
    );
    const second = Object.keys(standIns).length ? await full({ ...values, ...standIns }, context, options) : first;
    const errors = { ...touchedOnly(second.errors), ...touchedOnly(first.errors) };
    if (Object.keys(errors).length) return { values: {}, errors };
    // Field by field, so valid fields are normalised; an untouched invalid one stays as loaded.
    const out = {};
    Object.entries(schema.shape).forEach(([f, field]) => {
      const r = field.safeParse(values[f]);
      out[f] = r.success ? r.data : values[f];
    });
    return { values: out, errors: {} };
  };
}

/** The payload without the listed fields nobody changed. */
export function onlyTouched(payload, values, original, fields) {
  const out = { ...payload };
  fields.forEach((f) => { if (!isTouched(f, values, original)) delete out[f]; });
  return out;
}
