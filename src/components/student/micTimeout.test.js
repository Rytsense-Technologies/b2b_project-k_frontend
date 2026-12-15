// FE-03: a microphone granted after the time limit is switched off at once.
import { describe, expect, it, vi } from 'vitest';

vi.mock('livekit-client', () => ({ Room: class {}, RoomEvent: {}, Track: { Kind: { Audio: 'audio' } } }));
const { requestMicWithTimeout } = await import('./VoiceQnaPanel');

const fakeStream = () => {
  const track = { stop: vi.fn() };
  return { track, stream: { getTracks: () => [track] } };
};

describe('requestMicWithTimeout', () => {
  it('returns the stream when the browser answers in time', async () => {
    const { stream } = fakeStream();
    await expect(requestMicWithTimeout(() => Promise.resolve(stream), 50)).resolves.toBe(stream);
  });

  it('times out, then stops a stream that arrives late', async () => {
    vi.useFakeTimers();
    const { stream, track } = fakeStream();
    let grant;
    const late = new Promise((r) => { grant = r; });
    const result = requestMicWithTimeout(() => late, 100);
    const settled = result.catch((e) => e);
    vi.advanceTimersByTime(101);
    const err = await settled;
    expect(err.name).toBe('TimeoutError');
    grant(stream);
    await Promise.resolve();
    await Promise.resolve();
    expect(track.stop).toHaveBeenCalled();
    vi.useRealTimers();
  });
});
