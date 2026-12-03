'use client';

import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import QuirriLogo from '@/components/superadmin/QuirriLogo';
import RefreshingVideo from '@/components/shared/RefreshingVideo';
import { eduVideoApi } from '@/lib/api/admin/eduVideo';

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

  // Unknown id, another college's video, unpublished, or the file is gone: the API answers alike, so one message (D-22).
  if (failed || !JOB_ID.test(id || '')) {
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
        <RefreshingVideo controls autoPlay src={eduVideoApi.getDownloadUrl(id)} onError={() => setFailed(true)}>
          Your browser does not support embedded video playback.
        </RefreshingVideo>
      </div>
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
