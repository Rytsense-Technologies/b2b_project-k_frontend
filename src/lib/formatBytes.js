/** Human file size for upload lists (D-20: empty files show 0 KB, not 1 KB). */
const MB = 1024 * 1024;

export function formatMb(bytes) {
  const n = Number(bytes);
  if (!Number.isFinite(n) || n <= 0) return '0 KB';
  // A file that is not empty never reads "0 KB", and 1 byte under 1 MB never reads "1024 KB".
  if (n < 1024) return `${Math.round(n)} B`;
  if (Math.round(n / 1024) < 1024) return `${Math.round(n / 1024)} KB`;
  const mb = n / MB;
  return `${mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB`;
}
