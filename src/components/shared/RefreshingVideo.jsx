'use client';

import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';

/**
 * <video> for edu_video playback whose source survives URL expiry
 * (FRONTEND_CHANGES.md §6). `src` is the stable /edu_video/download/{id}
 * endpoint, which redirects to a signed storage link. SEC-14: every link lives
 * 15 minutes (backend VIDEO_LINK_EXPIRY_SECONDS = 900), so a long video, or one
 * paused for a while, outlives its link: the browser's next range request gets
 * 403 and the player errors. On error we request the endpoint again (fresh link),
 * seek back to where playback was and resume.
 */
// A real failure gets two fresh links; after that the error is shown. Counted since playback last carried on.
const MAX_REFRESHES = 2;
// A recovery counts as done only after this much real playback; until then a new error is the same failure.
const RECOVERED_AFTER_S = 3;
// Safety net for a link that fails again just after each short recovery (it would otherwise loop for ever).
// Counted since playback last ran normally for HEALTHY_AFTER_S, so a long video with many pauses never reaches it.
const MAX_TOTAL_REFRESHES = 30;
const HEALTHY_AFTER_S = 60;
// Seconds of real playback between two timeupdate events (times the playback rate); a bigger jump is a seek.
const MAX_PLAY_STEP_S = 1.5;
// A link that loaded this long ago and failed only now simply expired (a long pause): it is a new failure,
// not the previous one again, so it gets its own retries.
const STALE_LINK_MS = 60 * 1000;

function withBuster(src, n) {
  if (!src || !n) return src;
  return `${src}${src.includes('?') ? '&' : '?'}r=${n}`;
}

const RefreshingVideo = forwardRef(function RefreshingVideo({
  src, onError, onLoadedMetadata, onTimeUpdate, children, ...props
}, ref) {
  const videoRef = useRef(null);
  const resume = useRef(null); // { time, playing }
  const fails = useRef(0); // errors since playback last carried on; the retry limit counts these
  const used = useRef(0); // refreshes since playback last ran normally for HEALTHY_AFTER_S
  const played = useRef(null); // { last, total }: real playback since the last refresh, or null when none is pending
  const loadedAt = useRef(0); // when the current link last loaded
  // Also the cache-buster of the source (?r=n): it only ever grows, so every refresh is a new request.
  const [refreshes, setRefreshes] = useState(0);
  // The source is attached after mount. A server-rendered src starts loading before React attaches onError, so a refused
  // video failed unheard and stayed a black box for ever (D-22).
  const [mounted, setMounted] = useState(false);
  useEffect(() => { setMounted(true); }, []);

  useImperativeHandle(ref, () => videoRef.current);
  useEffect(() => {
    setRefreshes(0); resume.current = null; fails.current = 0; used.current = 0; played.current = null; loadedAt.current = 0;
  }, [src]);

  const handleError = useCallback((e) => {
    const el = videoRef.current;
    // Paused (or seeking while paused) past the link's life: nothing failed since the link loaded a while ago.
    if (!resume.current && loadedAt.current && Date.now() - loadedAt.current > STALE_LINK_MS) fails.current = 0;
    if (el && fails.current < MAX_REFRESHES && used.current < MAX_TOTAL_REFRESHES) {
      fails.current += 1;
      used.current += 1;
      // Until the fresh link loads, nothing counts as playback (the swap fires a timeupdate at 0).
      played.current = null;
      // Keep the first position: when a fresh link fails too, the player is already back at 0 (SEC-14).
      if (!resume.current) resume.current = { time: el.currentTime || 0, playing: !el.paused || el.autoplay };
      // FE-13: the media request cannot refresh the session itself. After 30 minutes the access cookie
      // has run out, so renew it first (a refused session goes to login), then ask for the video again.
      import('@/lib/axios')
        .then(({ refreshOrExpire }) => refreshOrExpire())
        .catch(() => false)
        .then(() => setRefreshes((n) => n + 1));
      return;
    }
    onError?.(e);
  }, [onError]);

  const handleLoadedMetadata = useCallback((e) => {
    const el = videoRef.current;
    const r = resume.current;
    loadedAt.current = Date.now();
    if (el && r) {
      resume.current = null;
      played.current = { last: null, total: 0 };
      if (r.time > 0) el.currentTime = Math.min(r.time, Math.max((el.duration || r.time) - 0.5, 0));
      if (r.playing) el.play().catch(() => {});
    }
    onLoadedMetadata?.(e);
  }, [onLoadedMetadata]);

  // Playback really carried on after a refresh (not just the first bytes loading, not a seek): after
  // RECOVERED_AFTER_S a later error gets its own retries; after HEALTHY_AFTER_S the safety net starts again.
  const handleTimeUpdate = useCallback((e) => {
    const el = videoRef.current;
    const p = played.current;
    if (el && p) {
      const now = el.currentTime;
      const step = p.last == null ? 0 : now - p.last;
      if (step > 0 && step <= MAX_PLAY_STEP_S * Math.max(1, el.playbackRate || 1)) p.total += step;
      p.last = now;
      if (p.total >= RECOVERED_AFTER_S) fails.current = 0;
      if (p.total >= HEALTHY_AFTER_S) {
        used.current = 0;
        played.current = null;
      }
    }
    onTimeUpdate?.(e);
  }, [onTimeUpdate]);

  return (
    // Captions <track> is passed as children when WebVTT exists for the job.
    // eslint-disable-next-line jsx-a11y/media-has-caption
    <video
      ref={videoRef}
      src={mounted ? withBuster(src, refreshes) : undefined}
      onError={handleError}
      onLoadedMetadata={handleLoadedMetadata}
      onTimeUpdate={handleTimeUpdate}
      {...props}
      // Videos are watch-only (owner, 16 Oct 2026): no download in the player menu or right-click.
      controlsList="nodownload"
      onContextMenu={(e) => e.preventDefault()}
    >
      {children}
    </video>
  );
});

export default RefreshingVideo;
