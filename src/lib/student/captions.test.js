// P4_DECP: GET /edu_video/captions/{job_id} serves WebVTT; 404 means no captions (hide the toggle).
import { describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import { applyCaptionsMode, captionsShowing, probeCaptions, watchCaptions } from './captions';

const res = (status, type = 'text/vtt; charset=utf-8') => ({ ok: status >= 200 && status < 300, status, headers: { get: () => type } });

describe('captions probe', () => {
  it('is available for a 200 WebVTT answer, with the login cookie', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(res(200));
    await expect(probeCaptions('/edu_video/captions/j1', fetchImpl)).resolves.toBe(true);
    expect(fetchImpl).toHaveBeenCalledWith('/edu_video/captions/j1', expect.objectContaining({ credentials: 'include' }));
  });

  it('is unavailable on 404, 401, a non-VTT body or a network error', async () => {
    await expect(probeCaptions('/c', vi.fn().mockResolvedValue(res(404)))).resolves.toBe(false);
    await expect(probeCaptions('/c', vi.fn().mockResolvedValue(res(401)), async () => false)).resolves.toBe(false);
    await expect(probeCaptions('/c', vi.fn().mockResolvedValue(res(200, 'text/html')))).resolves.toBe(false);
    await expect(probeCaptions('/c', vi.fn().mockRejectedValue(new Error('offline')))).resolves.toBe(false);
    await expect(probeCaptions('', vi.fn())).resolves.toBe(false);
  });

  it('FE-13: refreshes the session once on 401 and asks again', async () => {
    const fetchImpl = vi.fn().mockResolvedValueOnce(res(401)).mockResolvedValueOnce(res(200));
    const refresh = vi.fn().mockResolvedValue(true);
    await expect(probeCaptions('/c', fetchImpl, refresh)).resolves.toBe(true);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('shows or hides the captions text track', () => {
    const track = { kind: 'captions', mode: 'disabled' };
    const video = { textTracks: [track] };
    applyCaptionsMode(video, true);
    expect(track.mode).toBe('showing');
    applyCaptionsMode(video, false);
    expect(track.mode).toBe('hidden');
    expect(() => applyCaptionsMode(null, true)).not.toThrow();
  });

  it('follows the captions menu of the player itself (D-37)', () => {
    const tracks = Object.assign(new EventTarget(), { length: 1, 0: { kind: 'captions', mode: 'hidden' } });
    const onChange = vi.fn();
    const stop = watchCaptions({ textTracks: tracks }, onChange);
    tracks[0].mode = 'showing';
    tracks.dispatchEvent(new Event('change'));
    tracks[0].mode = 'disabled';
    tracks.dispatchEvent(new Event('change'));
    expect(onChange.mock.calls).toEqual([[true], [false]]);
    stop();
    tracks.dispatchEvent(new Event('change'));
    expect(onChange).toHaveBeenCalledTimes(2);
    expect(captionsShowing(null)).toBe(false);
    expect(() => watchCaptions(null, onChange)()).not.toThrow();
  });

  it('every player uses the shared captions: the menu drives the button, which names its action with no pressed state', () => {
    const shared = fs.readFileSync('src/components/shared/VideoCaptions.jsx', 'utf8');
    expect(shared).toMatch(/tracks\.addEventListener\('change', listener\)/);
    expect(shared).toMatch(/captions\.on \? 'Hide captions' : 'Show captions'/);
    expect(shared).not.toMatch(/aria-pressed=/);
    ['src/app/student/(portal)/subjects/page.jsx', 'src/components/shared/VideoPreviewModal.jsx', 'src/app/watch/[jobId]/page.jsx']
      .forEach((file) => {
        const src = fs.readFileSync(file, 'utf8');
        expect(src).toMatch(/useCaptions\(/);
        expect(src).toMatch(/<CaptionsTrack captions=\{captions\} \/>/);
        expect(src).toMatch(/onLoadedData=\{captions\.onLoadedData\}/);
      });
  });
});

describe('AI tutor transcript and question box (D-38)', () => {
  const src = fs.readFileSync('src/components/student/VoiceQnaPanel.jsx', 'utf8');

  it('the transcript comes before the question box, which stays under an open conversation', () => {
    expect(src.indexOf('className="sl-chat"')).toBeLessThan(src.indexOf('id="sl-type-q"'));
    expect(src).toMatch(/phase === 'idle' && turns\.length > 0/);
  });

  it('a failed send takes the place of the hint, and nothing pulls the student back to another conversation', () => {
    expect(src).toContain('sl-ask-err');
    expect(src).not.toContain('title="No answer yet"');
    expect(src).toMatch(/if \(wantedRef\.current !== asked\) return;/);
    expect(src).toMatch(/if \(wantedRef\.current !== id\) return;\s+setDetail\(data\);/);
  });

  it('a typed question goes to the conversation on screen', () => {
    expect(src).toContain('const target = selectedId || conversationId;');
    expect(src).not.toContain('const target = conversationId || selectedId;');
  });
});
