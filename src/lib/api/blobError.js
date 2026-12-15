/**
 * WIRE-05: a request made with `responseType: 'blob'` also gets its error body as a Blob, so the
 * server's JSON ({ detail: "Narrow your date range ..." }) is hidden from the message helpers and
 * the person only sees a generic "Could not export".
 *
 * Reads the Blob as text, parses it as JSON when it can, and puts the result back on
 * err.response.data. Plain text that is not JSON is kept as a string. Never throws; returns the
 * same error so callers can `throw await withReadableBlobError(err)`.
 */
function isBlobLike(value) {
  return Boolean(value) && typeof value === 'object' && typeof value.text === 'function'
    && (typeof Blob === 'undefined' || value instanceof Blob || 'size' in value);
}

export async function withReadableBlobError(err) {
  const data = err?.response?.data;
  if (!isBlobLike(data)) return err;
  try {
    const text = await data.text();
    let parsed = text;
    try {
      parsed = JSON.parse(text);
    } catch {
      /* not JSON: keep the text */
    }
    err.response.data = parsed;
  } catch {
    /* unreadable body: leave it as it was */
  }
  return err;
}

/** Run a blob request; on failure, rethrow with the server's message readable. */
export async function requestBlob(request) {
  try {
    return await request();
  } catch (err) {
    throw await withReadableBlobError(err);
  }
}
