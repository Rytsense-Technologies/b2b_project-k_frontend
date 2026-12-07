'use client';

import { useEffect, useRef, useState } from 'react';
import QuirriModal from '@/components/superadmin/QuirriModal';
import { Icon } from '@/components/student/ui';
import RefreshingVideo from '@/components/shared/RefreshingVideo';
import TopicMarkers from '@/components/shared/TopicMarkers';
import { CaptionsButton, CaptionsTrack, CaptionsTranscript, CaptionWords, useCaptions } from '@/components/shared/VideoCaptions';
import { eduVideoApi } from '@/lib/api/admin/eduVideo';

/**
 * Plays a finished edu_video job inline instead of only offering a bare
 * download link (GET /edu_video/download/{job_id} - see
 * CONTENT_VIDEO_GENERATION_BACKEND_INTEGRATION.md). A plain <a href> works
 * for downloading, but some browsers just save the file silently instead
 * of showing anything, which reads as "I can't view this" even though the
 * link itself was fine. The <video> tag hits the same authenticated
 * endpoint directly - browsers attach cookies to media requests the same
 * way they do for a top-level navigation, so no separate auth wiring is
 * needed here.
 */
/** The app's own watch page: the raw S3 file in a tab shows the browser's Download option. */
export function watchHref(jobId, title) {
  if (!jobId) return null;
  const q = title ? `?title=${encodeURIComponent(title)}` : '';
  return `/watch/${encodeURIComponent(jobId)}${q}`;
}

export default function VideoPreviewModal({ open, onClose, title, src, jobId }) {
  const href = watchHref(jobId, title);
  const videoRef = useRef(null);
  const [markers, setMarkers] = useState([]);
  const [time, setTime] = useState(0);
  const [failed, setFailed] = useState(false);
  useEffect(() => { setFailed(false); }, [open, src]);
  // Captions only with a job id (D-68 phase 1); a caller without one gets the player as before.
  const captions = useCaptions(open ? jobId || null : null, videoRef, { player: open && src && !failed ? src : null });
  const seek = (s) => {
    if (!videoRef.current) return;
    videoRef.current.currentTime = s;
    videoRef.current.play?.().catch(() => {});
  };
  useEffect(() => {
    setMarkers([]);
    setTime(0);
    if (!open || !jobId) return undefined;
    let alive = true;
    // A video made before topics existed simply shows none.
    eduVideoApi.timeline(jobId).then((d) => { if (alive) setMarkers(d?.markers || []); }).catch(() => {});
    return () => { alive = false; };
  }, [open, jobId]);
  return (
    <QuirriModal open={open} onClose={onClose} title={title || 'Video preview'} wide>
      {src && failed ? (
        <p role="alert" style={{ margin: 0, fontSize: 14, lineHeight: '22px' }}>
          This video can&apos;t be played. It may have been removed, or you may not have access to it. Close this window and try again.
        </p>
      ) : src ? (
        <div className="fa-video">
          <div className="fa-video-stage">
            <RefreshingVideo
              ref={videoRef}
              controls
              autoPlay
              src={src}
              onError={() => setFailed(true)}
              onTimeUpdate={(e) => setTime(Math.floor(e.currentTarget.currentTime))}
              onLoadedData={captions.onLoadedData}
            >
              <CaptionsTrack captions={captions} />
              Your browser does not support embedded video playback.
            </RefreshingVideo>
          </div>
          <CaptionWords captions={captions} videoRef={videoRef} />
          {captions.hasCaptions ? (
            <div className="vc-bar">
              <CaptionsButton captions={captions} />
              <CaptionsTranscript captions={captions} videoRef={videoRef} onSeek={seek} />
            </div>
          ) : null}
          <TopicMarkers markers={markers} time={time} onSeek={seek} />
          {href ? (
            <div className="fa-video-foot">
              <span><Icon name="info" size={16} /> Want a bigger view? Open it in a new tab.</span>
              <a href={href} target="_blank" rel="noopener noreferrer" className="sd-btn sd-btn--ghost sd-btn--sm">
                Open in a new tab <Icon name="arrow" size={16} />
              </a>
            </div>
          ) : null}
        </div>
      ) : null}
    </QuirriModal>
  );
}
