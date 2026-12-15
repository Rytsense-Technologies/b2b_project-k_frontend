'use client';

import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';

/**
 * <video> for edu_video playback whose source survives URL expiry
 * (FRONTEND_CHANGES.md §6). `src` is the stable /edu_video/download/{id}
 * endpoint, which redirects to a presigned S3 URL valid for 1 hour. After
 * that, the browser's next range request hits the expired S3 URL (403) and
 * the player errors. On error we request the endpoint again (fresh URL),
 * seek back to where playback was and resume - at most MAX_REFRESHES times.
 */
// SEC-14: the signed link lives twice the video's length plus 10 minutes (at most an hour, maybe 5 minutes later).
// Two fresh links are enough; after that the error is real and shown.
const MAX_REFRESHES = 2;
// A recovery counts as done only after this much real playback; until then a new error is the same failure.
const RECOVERED_AFTER_S = 3;
// Hard limit per video, whatever happens (one link expiry per pause of an hour or so).
const MAX_TOTAL_REFRESHES = 6;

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
  const recoveredFrom = useRef(null); // position playback restarted from after a refresh
  const [refreshes, setRefreshes] = useState(0);
  // The source is attached after mount. A server-rendered src starts loading before React attaches onError, so a refused
  // video failed unheard and stayed a black box for ever (D-22).
  const [mounted, setMounted] = useState(false);
  useEffect(() => { setMounted(true); }, []);

  useImperativeHandle(ref, () => videoRef.current);
  useEffect(() => {
    setRefreshes(0); resume.current = null; fails.current = 0; recoveredFrom.current = null;
  }, [src]);

  const handleError = useCallback((e) => {
    const el = videoRef.current;
    if (el && fails.current < MAX_REFRESHES && refreshes < MAX_TOTAL_REFRESHES) {
      fails.current += 1;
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
  }, [onError, refreshes]);

  const handleLoadedMetadata = useCallback((e) => {
    const el = videoRef.current;
    const r = resume.current;
    if (el && r) {
      resume.current = null;
      recoveredFrom.current = r.time || 0;
      if (r.time > 0) el.currentTime = Math.min(r.time, Math.max((el.duration || r.time) - 0.5, 0));
      if (r.playing) el.play().catch(() => {});
    }
    onLoadedMetadata?.(e);
  }, [onLoadedMetadata]);

  // Playback really carried on after a refresh (not just the first bytes loading): a later expiry gets its own retries.
  const handleTimeUpdate = useCallback((e) => {
    const el = videoRef.current;
    if (el && recoveredFrom.current != null && el.currentTime - recoveredFrom.current >= RECOVERED_AFTER_S) {
      recoveredFrom.current = null;
      fails.current = 0;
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
