'use client';

import { Suspense, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import QuirriLogo from '@/components/superadmin/QuirriLogo';
import RefreshingVideo from '@/components/shared/RefreshingVideo';
import TopicMarkers from '@/components/shared/TopicMarkers';
import { CaptionsButton, CaptionsTrack, CaptionsTranscript, CaptionWords, useCaptions } from '@/components/shared/VideoCaptions';
import { eduVideoApi } from '@/lib/api/admin/eduVideo';
import '@/styles/portalStyles';

/**
 * "Open in a new tab" target for a chapter video. The tab used to open the presigned S3 file itself,
 * where the browser's own player offers Download. Videos are watch-only (owner, 16 Oct 2026), so the
 * new tab plays through the same player as the in-page preview: no download in the menu, no right-click.
 * The API still decides who may watch (GET /edu_video/download/{job_id} checks the role and scope).
 */
const JOB_ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

function WatchVideo() {
  const { jobId } = useParams();
  const title = useSearchParams().get('title') || 'Chapter video';
  const id = Array.isArray(jobId) ? jobId[0] : jobId;
  const [failed, setFailed] = useState(false);
  const valid = JOB_ID.test(id || '');
  const videoRef = useRef(null);
  const [markers, setMarkers] = useState([]);
  const [time, setTime] = useState(0);
  // Captions and topics, as in the preview window (D-68). Neither delays the video; without them nothing is shown.
  const captions = useCaptions(valid && !failed ? id : null, videoRef, { player: valid && !failed ? id : null });
  useEffect(() => {
    setMarkers([]);
    if (!valid) return undefined;
    let alive = true;
    eduVideoApi.timeline(id).then((d) => { if (alive) setMarkers(d?.markers || []); }).catch(() => {});
    return () => { alive = false; };
  }, [id, valid]);
  const seek = (s) => {
    if (!videoRef.current) return;
    videoRef.current.currentTime = s;
    videoRef.current.play?.().catch(() => {});
  };

  // Unknown id, another college's video, unpublished, or the file is gone: the API answers alike, so one message (D-22).
  if (failed || !valid) {
    return (
      <main style={{ minHeight: '100dvh', display: 'grid', placeItems: 'center', padding: 16, background: 'var(--canvas, #EEF0F0)' }}>
          <div
            style={{
              width: '100%', maxWidth: 480, padding: 32, borderRadius: 8, background: 'var(--neutral-0, #fff)',
              border: '1px solid var(--line-soft)', textAlign: 'left',
            }}
          >
            <QuirriLogo />
            <h1 style={{ fontSize: 22, lineHeight: '30px', fontWeight: 500, margin: '24px 0 0' }}>This video isn&apos;t available</h1>
            <p style={{ margin: '8px 0 0', fontSize: 14, lineHeight: '22px', color: 'var(--muted-2)' }}>
              The link may be old or mistyped, or you may not have access to this video.
            </p>
            <div style={{ marginTop: 24 }}>
              {/* "/" sends a signed-in user to their own portal home. */}
              <Link className="sd-btn sd-btn--amber" style={{ borderRadius: 6, background: '#F5821F', color: '#fff' }} href="/" prefetch={false}>
                Go to your home page
              </Link>
            </div>
          </div>
      </main>
    );
  }

  return (
    <main className="wv-page">
      <h1 className="wv-title">{title}</h1>
      <div className="wv-stage">
        <RefreshingVideo
          ref={videoRef}
          controls
          autoPlay
          src={eduVideoApi.getDownloadUrl(id)}
          onError={() => setFailed(true)}
          onTimeUpdate={(e) => setTime(Math.floor(e.currentTarget.currentTime))}
          onLoadedData={captions.onLoadedData}
        >
          <CaptionsTrack captions={captions} />
          Your browser does not support embedded video playback.
        </RefreshingVideo>
      </div>
      <CaptionWords captions={captions} videoRef={videoRef} tone="dark" />
      {captions.hasCaptions || markers.length ? (
        <div className="wv-extras">
          {captions.hasCaptions ? (
            <div className="wv-panel vc-bar">
              <CaptionsButton captions={captions} className="sd-btn sd-btn--outline sd-btn--sm" />
              <CaptionsTranscript captions={captions} videoRef={videoRef} onSeek={seek} />
            </div>
          ) : null}
          {markers.length ? (
            <div className="wv-panel">
              <TopicMarkers markers={markers} time={time} onSeek={seek} />
            </div>
          ) : null}
        </div>
      ) : null}
    </main>
  );
}

export default function WatchVideoPage() {
  return (
    <Suspense fallback={<main className="wv-page" />}>
      <WatchVideo />
    </Suspense>
  );
}
