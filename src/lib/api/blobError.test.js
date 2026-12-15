// WIRE-05: export errors arrive as Blobs; the server's sentence must reach the toast.
import { describe, expect, it } from 'vitest';
import { getApiErrorMessage } from './errors';
import { requestBlob, withReadableBlobError } from './blobError';

const blobError = (body, type = 'application/json', status = 400) => ({
  isAxiosError: true,
  response: { status, data: new Blob([body], { type }) },
});

describe('withReadableBlobError', () => {
  it('turns a JSON Blob body back into { detail } for the message helper', async () => {
    const err = await withReadableBlobError(blobError(JSON.stringify({ detail: 'Narrow your date range to 90 days or less.' })));
    expect(err.response.data).toEqual({ detail: 'Narrow your date range to 90 days or less.' });
    expect(getApiErrorMessage(err, 'Could not export')).toBe('Narrow your date range to 90 days or less.');
  });

  it('keeps a non-JSON body as text', async () => {
    const err = await withReadableBlobError(blobError('Service unavailable', 'text/plain', 503));
    expect(err.response.data).toBe('Service unavailable');
  });

  it('leaves other errors alone', async () => {
    const err = { response: { status: 500, data: { detail: 'x' } } };
    expect(await withReadableBlobError(err)).toBe(err);
    expect(await withReadableBlobError(undefined)).toBeUndefined();
  });

  it('requestBlob rethrows with the readable body and passes success through', async () => {
    await expect(requestBlob(async () => { throw blobError('{"detail":"Too many rows."}'); }))
      .rejects.toMatchObject({ response: { data: { detail: 'Too many rows.' } } });
    await expect(requestBlob(async () => ({ data: 'ok' }))).resolves.toEqual({ data: 'ok' });
  });
});
