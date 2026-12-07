'use client';

import { Fragment, useCallback, useEffect, useId, useRef, useState } from 'react';
import { eduVideoApi } from '@/lib/api/admin/eduVideo';
import { applyCaptionsMode, captionsShowing, probeCaptions } from '@/lib/student/captions';
import { formatClock } from '@/lib/videoTimeline';
import { cleanCues, indexAt, openAt, vttText } from '@/lib/videoWords';

/**
 * Captions for every chapter-video player (D-68 / D-37): the student page, the preview window and the new-tab player.
 *
 * - The WebVTT track (GET /edu_video/captions/{id}) is added only when that answers 200; without it there is no button and
 *   the video plays exactly as before. Checking never delays playback.
 * - Off by default. "Show captions" / "Hide captions" names the action; the player's own captions menu is followed.
 * - With captions on, the words of the current caption are shown under the video and the spoken word is highlighted
 *   (GET /edu_video/captions/{id}/words, estimated times, highlighting only). The video's own caption line is then hidden so the
 *   text is not shown twice, except in full screen, where only the video's own line can be seen. Without word times the
 *   video's own captions are shown as before.
 * - The track stays loaded ("hidden") while captions are off, so the transcript panel can list its phrases.
 *
 * `player` must change whenever the <video> element is replaced (another chapter, a retry), so listeners move to it.
 */
export function useCaptions(jobId, videoRef, { player = null } = {}) {
  const [probe, setProbe] = useState({ jobId: null, ok: false });
  const [on, setOn] = useState(false);
  const [words, setWords] = useState({ jobId: null, cues: null }); // cues: null (not asked) | 'loading' | [] | false
  const [fullscreen, setFullscreen] = useState(false);
  const jobRef = useRef(jobId);
  jobRef.current = jobId;
  const expected = useRef(false); // the mode this hook last gave the track (true = on screen)

  // Another video: nothing of the last one stays (state, captions, words).
  useEffect(() => {
    setOn(false);
    setProbe({ jobId, ok: false });
    setWords({ jobId, cues: null });
    if (!jobId) return undefined;
    let alive = true;
    probeCaptions(eduVideoApi.getCaptionsUrl(jobId)).then((ok) => { if (alive) setProbe({ jobId, ok }); });
    return () => { alive = false; };
  }, [jobId]);
  const hasCaptions = Boolean(jobId) && probe.ok && probe.jobId === jobId;

  // Word times: asked once per video, the first time its captions are switched on. A failure (or 404) keeps today's captions.
  useEffect(() => {
    if (!hasCaptions || !on || words.jobId !== jobId || words.cues !== null) return;
    setWords({ jobId, cues: 'loading' });
    eduVideoApi.captionWords(jobId)
      .then((d) => { if (jobRef.current === jobId) setWords({ jobId, cues: cleanCues(d?.cues) }); })
      .catch(() => { if (jobRef.current === jobId) setWords({ jobId, cues: false }); });
  }, [hasCaptions, on, jobId, words]);
  const cues = words.jobId === jobId && Array.isArray(words.cues) && words.cues.length ? words.cues : null;

  useEffect(() => {
    const video = videoRef.current;
    const update = () => {
      const v = videoRef.current;
      const fs = document.fullscreenElement || document.webkitFullscreenElement;
      setFullscreen(Boolean(v && ((fs && (fs === v || fs.contains?.(v))) || v.webkitDisplayingFullscreen)));
    };
    update();
    document.addEventListener('fullscreenchange', update);
    document.addEventListener('webkitfullscreenchange', update);
    video?.addEventListener('webkitbeginfullscreen', update);
    video?.addEventListener('webkitendfullscreen', update);
    return () => {
      document.removeEventListener('fullscreenchange', update);
      document.removeEventListener('webkitfullscreenchange', update);
      video?.removeEventListener('webkitbeginfullscreen', update);
      video?.removeEventListener('webkitendfullscreen', update);
    };
  }, [videoRef, player, hasCaptions]);

  const wordLine = hasCaptions && on && Boolean(cues) && !fullscreen;
  const nativeOn = hasCaptions && on && !wordLine;
  const wordLineRef = useRef(wordLine);
  wordLineRef.current = wordLine;

  /** Gives the track its mode now; also the <video>'s onLoadedData (a new source, a refreshed URL). */
  const apply = useCallback(() => {
    const video = videoRef.current;
    if (!video || !hasCaptions) return;
    expected.current = nativeOn;
    applyCaptionsMode(video, nativeOn);
  }, [videoRef, hasCaptions, nativeOn]);
  useEffect(() => { apply(); }, [apply, player]);

  // The player's own captions menu (and full screen, where it is the only switch): the button follows it.
  useEffect(() => {
    const video = videoRef.current;
    const tracks = video?.textTracks;
    if (!hasCaptions || !tracks?.addEventListener) return undefined;
    const listener = () => {
      const showing = captionsShowing(video);
      if (showing === expected.current) return;
      if (showing && wordLineRef.current) {
        // Already shown under the video: keep one copy.
        expected.current = false;
        applyCaptionsMode(video, false);
        return;
      }
      expected.current = showing;
      if (!showing) applyCaptionsMode(video, false); // switched off in the menu: keep the cues loaded for the transcript
      setOn(showing);
    };
    tracks.addEventListener('change', listener);
    return () => tracks.removeEventListener('change', listener);
  }, [videoRef, player, hasCaptions]);

  return {
    jobId,
    hasCaptions,
    on: hasCaptions && on,
    toggle: () => setOn((v) => !v),
    trackSrc: jobId ? eduVideoApi.getCaptionsUrl(jobId) : '',
    cues: wordLine ? cues : null,
    player,
    onLoadedData: apply,
  };
}

/** The captions <track>, inside the <video>, only when the video has captions. */
export function CaptionsTrack({ captions }) {
  if (!captions?.hasCaptions) return null;
  return <track kind="captions" srcLang="en" label="English" src={captions.trackSrc} />;
}

/** "Show captions" / "Hide captions" (the label names the action, so no aria-pressed). Nothing without captions. */
export function CaptionsButton({ captions, className = 'sd-btn sd-btn--ghost sd-btn--sm' }) {
  if (!captions?.hasCaptions) return null;
  return (
    <button type="button" className={className} onClick={captions.toggle}>
      {captions.on ? 'Hide captions' : 'Show captions'}
    </button>
  );
}

/** The words of the caption being spoken, under the video, with the spoken word highlighted. */
export function CaptionWords({ captions, videoRef, tone = 'light' }) {
  const cues = captions?.cues || null;
  const [pos, setPos] = useState({ cue: -1, word: -1 });

  useEffect(() => {
    const video = videoRef.current;
    if (!cues || !video) {
      setPos({ cue: -1, word: -1 });
      return undefined;
    }
    let frame = 0;
    const tick = () => {
      const t = video.currentTime || 0;
      const cue = indexAt(cues, t);
      const word = cue >= 0 ? indexAt(cues[cue].words, t) : -1;
      setPos((p) => (p.cue === cue && p.word === word ? p : { cue, word }));
      frame = !video.paused && !video.ended ? requestAnimationFrame(tick) : 0;
    };
    const restart = () => {
      cancelAnimationFrame(frame);
      tick();
    };
    const events = ['play', 'playing', 'pause', 'seeked', 'ratechange', 'loadeddata'];
    events.forEach((e) => video.addEventListener(e, restart));
    restart();
    return () => {
      cancelAnimationFrame(frame);
      events.forEach((e) => video.removeEventListener(e, restart));
    };
  }, [cues, videoRef, captions?.player]);

  if (!cues) return null;
  const cue = pos.cue >= 0 ? cues[pos.cue] : null;
  return (
    // The same words as the captions track, which screen readers already ignore: not announced.
    <div className={`vc-words${tone === 'dark' ? ' is-dark' : ''}`} aria-hidden="true">
      {cue ? cue.words.map((w, i) => (
        <Fragment key={i}>
          {i ? ' ' : null}
          <span className={i === pos.word ? 'is-now' : undefined}>{w.text}</span>
        </Fragment>
      )) : <span className="vc-words-idle">&nbsp;</span>}
    </div>
  );
}

function captionTrack(video) {
  const tracks = video?.textTracks;
  for (let i = 0; i < (tracks?.length || 0); i += 1) {
    if (tracks[i].kind === 'captions' || tracks[i].kind === 'subtitles') return tracks[i];
  }
  return null;
}

/**
 * The captions as a list of phrases (closed by default). The phrase being spoken is marked; a phrase jumps to its start.
 * Read from the video's own track: nothing is downloaded twice. A student (`reached` = seconds watched) cannot jump past what
 * was watched until the lecture is complete; staff (`reached` null) can jump anywhere.
 */
export function CaptionsTranscript({ captions, videoRef, reached = null, complete = false, onSeek, idleHint = '' }) {
  const [open, setOpen] = useState(false);
  const [phrases, setPhrases] = useState([]);
  const [now, setNow] = useState(-1);
  const boxRef = useRef(null);
  const userScrolledAt = useRef(0);
  const panelId = useId();
  const hasCaptions = Boolean(captions?.hasCaptions);

  useEffect(() => { setOpen(false); }, [captions?.jobId]);

  useEffect(() => {
    setPhrases([]);
    setNow(-1);
    const video = videoRef.current;
    if (!hasCaptions || !video) return undefined;
    let list = [];
    const read = () => {
      const cues = captionTrack(video)?.cues;
      if (!cues?.length) return;
      list = Array.from(cues, (c) => ({ start: c.startTime, end: c.endTime, text: vttText(c.text) })).filter((c) => c.text);
      setPhrases(list);
    };
    const tick = () => setNow(indexAt(list, video.currentTime || 0));
    const trackEl = video.querySelector('track');
    trackEl?.addEventListener('load', read);
    video.addEventListener('loadeddata', read);
    video.addEventListener('timeupdate', tick);
    video.addEventListener('seeked', tick);
    read();
    tick();
    return () => {
      trackEl?.removeEventListener('load', read);
      video.removeEventListener('loadeddata', read);
      video.removeEventListener('timeupdate', tick);
      video.removeEventListener('seeked', tick);
    };
  }, [hasCaptions, videoRef, captions?.player, captions?.trackSrc]);

  // Keep the spoken phrase in view inside the box (never the page), unless the reader scrolled it in the last few seconds.
  useEffect(() => {
    const box = boxRef.current;
    if (!open || !box || now < 0 || Date.now() - userScrolledAt.current < 4000) return;
    const item = box.querySelector(`[data-i="${now}"]`);
    if (!item) return;
    const top = item.offsetTop - box.offsetTop;
    if (top < box.scrollTop || top + item.offsetHeight > box.scrollTop + box.clientHeight) {
      box.scrollTop = Math.max(0, top - box.clientHeight / 3);
    }
  }, [now, open]);

  if (!hasCaptions) return null;
  const markUserScroll = () => { userScrolledAt.current = Date.now(); };
  const firstLocked = phrases.findIndex((p) => !openAt(p.start, reached, complete));
  return (
    <section className="vc-tr">
      <button
        type="button"
        className="sd-btn sd-btn--ghost sd-btn--sm vc-tr-toggle"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((v) => !v)}
      >
        {open ? 'Hide transcript' : 'Show transcript'}
      </button>
      {open ? (
        <div id={panelId}>
          {phrases.length ? (
            <ol
              ref={boxRef}
              className="vc-tr-list"
              aria-label="Transcript"
              onWheel={markUserScroll}
              onTouchMove={markUserScroll}
              onPointerDown={markUserScroll}
              onKeyDown={markUserScroll}
            >
              {phrases.map((p, i) => {
                const enabled = openAt(p.start, reached, complete);
                return (
                  <li key={`${p.start}-${i}`} data-i={i}>
                    {i === firstLocked ? <p className="vt-hint vc-tr-lock">Watch up to here to unlock</p> : null}
                    <button
                      type="button"
                      className="vc-phrase"
                      aria-current={i === now ? 'true' : undefined}
                      aria-disabled={enabled ? undefined : 'true'}
                      onClick={() => { if (enabled) onSeek?.(p.start); }}
                    >
                      <span className="vt-time">{formatClock(p.start)}</span>
                      <span className="vc-phrase-t">{p.text}</span>
                    </button>
                  </li>
                );
              })}
            </ol>
          ) : (
            <p className="vt-hint">{idleHint || 'The transcript appears once the video has loaded.'}</p>
          )}
        </div>
      ) : null}
    </section>
  );
}
