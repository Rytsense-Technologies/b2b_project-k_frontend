import { isInstitutionDisabled } from '@/lib/auth/refreshOutcome';

/**
 * Strip Pydantic/FastAPI prefixes and map known codes to calm Quirri copy (D-14).
 */
export function friendlyValidationMessage(msg) {
  let text = String(msg ?? '').trim();
  if (!text) return '';
  text = text.replace(/^(Value error|Assertion failed|Validation error),\s*/i, '');
  if (/duplicate administrator email/i.test(text)) {
    return 'Two administrators share this email. Use a different email for each.';
  }
  if (/^value is not a valid email address/i.test(text)) return 'Enter a valid email address.';
  return text;
}

/**
 * FastAPI 422 entries about a URL parameter (a bad id or filter in an address) are validator
 * text for developers, not for users. Entries about a submitted form stay readable.
 */
export function readableValidationParts(detail) {
  const parts = detail
    .filter((item) => !['path', 'query'].includes(item?.loc?.[0]))
    .map((item) => {
      const raw = typeof item === 'string' ? item : item?.msg || item?.message;
      return friendlyValidationMessage(raw);
    })
    .filter(Boolean);
  if (!parts.length && detail.length) return ['That link is not valid. Check the address and try again.'];
  return parts;
}

export const EMAIL_TAKEN_MESSAGE = 'This email already has an account. Use a different email.';

const LOCATION_FIELDS = ['state', 'district', 'city', 'pincode'];
const LOCATION_LABEL = { state: 'State', district: 'District', city: 'City', pincode: 'Pincode' };

/** "state, district" / "district and pincode" -> the location fields named in an API sentence. */
function locationFieldsIn(list) {
  return String(list || '')
    .split(/,\s*|\s+and\s+/)
    .map((x) => x.trim().toLowerCase())
    .filter((x) => LOCATION_FIELDS.includes(x));
}

/**
 * University / college location edits answer with one sentence (merged API, D-03/D-04):
 * "state, district cannot be removed.", "Add the district, pincode as well.", or a state / district /
 * pincode mismatch. Returns [[field, message], ...] (empty when the sentence is about something else).
 */
export function locationFieldErrors(message) {
  const text = String(message || '').trim();
  const removed = /^(.+?) cannot be removed\.?$/i.exec(text);
  if (removed) {
    return locationFieldsIn(removed[1]).map((f) => [f, `${LOCATION_LABEL[f]} cannot be removed. Enter it again.`]);
  }
  const missing = /^Add the (.+?) as well\.?$/i.exec(text);
  if (missing) {
    return locationFieldsIn(missing[1]).map((f) => [f, `Add the ${f} as well.`]);
  }
  if (/^Select a state or union territory from the list/i.test(text)) return [['state', text]];
  if (/ is not a district of /i.test(text)) return [['district', text]];
  if (/^Pincode .+ does not belong to /i.test(text)) return [['pincode', text]];
  return [];
}

/**
 * D-26 (merged API): PATCH /users/{id} with a new address can be refused on the address itself -
 * a deactivated account (409), an account with no address, too many changes in an hour, or
 * "Enter a valid email address." These belong under the e-mail field, not only in a toast.
 */
export const isEmailChangeRefusal = (message) => (
  /before changing its email|no email address to notify|email was changed too many times|^Enter a valid email address/i
    .test(String(message || ''))
);

/** Profile / user edits: the phone rule comes back as a plain 422 sentence. */
export const isPhoneRuleMessage = (message) => /Indian mobile number/i.test(String(message || ''));

/**
 * Map FastAPI 422 `detail[]` onto react-hook-form field errors (D-14).
 * Returns true when at least one field error was applied (caller should skip toast-only).
 * `phoneField`: the form's name for the phone input (Settings calls it `phone`).
 */
export function applyApiFieldErrors(err, setError, {
  focus = true, values = null, nameField = 'name', phoneField = 'phone_number',
} = {}) {
  if (typeof setError !== 'function') return false;
  const detail = err?.response?.data?.detail;
  let applied = false;

  const setField = (name, message) => {
    if (!name || !message) return;
    // A field this form does not show would swallow the message: leave it to the toast.
    if (values && !(String(name).split('.')[0] in values)) return;
    setError(name, { type: 'server', message }, focus && !applied ? { shouldFocus: true } : undefined);
    applied = true;
  };

  if (typeof detail === 'string') {
    const message = friendlyValidationMessage(detail);
    if (/administrators share this email|duplicate administrator email/i.test(message)) {
      setField('admins', message);
    }
    // 409: the address already belongs to an account. Show it on the e-mail field it is about.
    const taken = /^Email\(s\) already registered:\s*(.+)$/i.exec(message);
    if (taken) {
      const emails = taken[1].split(',').map((x) => x.trim().toLowerCase());
      (values?.admins || []).forEach((admin, i) => {
        if (emails.includes(String(admin?.email || '').trim().toLowerCase())) {
          setField(`admins.${i}.email`, EMAIL_TAKEN_MESSAGE);
        }
      });
    } else if (/^Email already registered\.?$/i.test(message)) {
      setField('email', EMAIL_TAKEN_MESSAGE);
    } else if (/^This email can't be used/i.test(message) || isEmailChangeRefusal(message)) {
      setField('email', message);
    } else if (/^Subject code .+ already exists/i.test(message) || /^Code may contain/i.test(message)) {
      setField('code', message);
    } else if (/ already exists in (this|your)? ?|^".+" already exists/i.test(message)) {
      setField(nameField, message); // duplicate department, programme, subject, chapter, semester
    } else if (isPhoneRuleMessage(message)) {
      setField(phoneField, message);
    } else {
      locationFieldErrors(message).forEach(([field, text]) => setField(field, text));
    }
    return applied;
  }

  if (!Array.isArray(detail) || !detail.length) return false;

  detail.forEach((item) => {
    if (!item || typeof item !== 'object') return;
    const loc = Array.isArray(item.loc) ? item.loc : [];
    if (['path', 'query'].includes(loc[0])) return;
    const start = loc[0] === 'body' ? 1 : 0;
    const path = loc.slice(start).map(String).join('.');
    const message = friendlyValidationMessage(item.msg || item.message);
    if (!message) return;
    if (path) {
      setField(path, message);
      return;
    }
    if (/administrators share this email|duplicate administrator email/i.test(message)) {
      setField('admins', message);
    }
  });

  return applied;
}

const AXIOS_TEXT = /^(Request failed with status code \d+|Network Error|timeout of \d+ms exceeded|Request aborted|canceled)$/i;

/**
 * Turn FastAPI / axios errors into calm, user-facing copy.
 */
export function getApiErrorMessage(err, fallback = 'Something went wrong. Please try again.') {
  if (!err) return fallback;

  // FE-16: axios' own text ("Request failed with status code 500", "Network Error", "timeout of …")
  // is for developers. Only a message the server wrote, or one our code wrote, reaches the user.
  const ownMessage = err.response || AXIOS_TEXT.test(String(err.message || '')) ? undefined : err.message;
  const detail = err.response?.data?.detail ?? err.response?.data?.message ?? ownMessage;
  if (!detail) return fallback;

  if (typeof detail === 'string') {
    if (detail === 'Not Found' || AXIOS_TEXT.test(detail)) return fallback;
    if (/^\s*<(!doctype|html)/i.test(detail)) return fallback;
    return friendlyValidationMessage(detail) || detail;
  }

  if (Array.isArray(detail)) {
    const parts = readableValidationParts(detail);
    if (parts.length) return parts.join(' ');
  }

  if (typeof detail === 'object' && detail.msg) {
    return friendlyValidationMessage(detail.msg) || detail.msg;
  }

  return fallback;
}

/**
 * Only a wrong email or password feeds the client-side attempt counter (FE-17, WIRE-09):
 * 403 (deactivated college / account) and "college access switched off" are not wrong passwords.
 */
export function isCredentialFailure(err) {
  const status = err?.response?.status ?? err?.status;
  const detail = err?.response?.data?.detail ?? err?.data?.detail;
  return status === 401 && !isInstitutionDisabled(detail);
}

const STATUS_FALLBACK = {
  400: 'That request could not be completed. Check the details and try again.',
  403: 'You don’t have permission to do this.',
  404: 'We couldn’t find that. It may have been removed.',
  408: 'The server took too long to answer. Please try again.',
  413: 'That file or request is too large.',
  429: 'Too many requests. Please wait a moment and try again.',
};

/**
 * FE-16: pages often show `error.message` straight from a failed request. For an HTTP error that is
 * axios' own "Request failed with status code 500", so the API clients replace it with the server's
 * sentence or a plain one for the status. The response, status and detail stay on the error.
 */
export const CONNECTION_MESSAGE = 'Can’t connect right now. Check your internet connection and try again.';

export function withReadableMessage(err) {
  if (!err || typeof err.message !== 'string' || !AXIOS_TEXT.test(err.message)) return err;
  if (!err.response) {
    // No answer at all (network down, timeout). A cancelled request keeps its own message.
    if (err.code === 'ERR_CANCELED' || /^canceled$/i.test(err.message)) return err;
    try { err.message = CONNECTION_MESSAGE; } catch { /* read-only */ }
    return err;
  }
  const status = err.response.status;
  const fallback = STATUS_FALLBACK[status]
    || (status >= 500 ? 'Something went wrong on our side. Please try again in a moment.' : 'Something went wrong. Please try again.');
  try {
    err.message = getApiErrorMessage(err, fallback);
  } catch { /* read-only message: leave it */ }
  return err;
}
