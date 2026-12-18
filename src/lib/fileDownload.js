/**
 * Save a Blob as a file in the browser.
 *
 * FE-14: the anchor is attached to the document while it is clicked (Firefox ignores a click on a
 * detached anchor), and the object URL is revoked a minute later, not straight after the click:
 * Safari and Firefox read the URL after click() returns, so an immediate revoke cancels the download.
 */
export const REVOKE_DELAY_MS = 60_000;

export function saveBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  a.style.display = 'none';
  document.body.appendChild(a);
  try {
    a.click();
  } finally {
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), REVOKE_DELAY_MS);
  }
}

/**
 * One CSV cell. A value Excel / Sheets would run as a formula (starts with = + - @, tab or
 * carriage return) is kept as text with a leading single quote. A "+" or "-" value made only of
 * digits, spaces, dots, dashes and brackets is an ordinary value (phone number, negative number)
 * and stays as it is; anything more after the sign ("-1+cmd|...") is escaped.
 */
export function csvCell(value) {
  let s = String(value ?? '');
  if (/^[=@\t\r]/.test(s) || (/^[+-]/.test(s) && !/^[+-][\d\s().-]*\d[\d\s().-]*$/.test(s))) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
