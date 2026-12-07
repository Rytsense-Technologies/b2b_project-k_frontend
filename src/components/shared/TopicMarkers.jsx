'use client';

import { useId } from 'react';
import { currentMarker, formatClock, markerOpen } from '@/lib/videoTimeline';

/**
 * The topics of a video as a list of buttons that jump to their start. With `reached` (a student) a topic that has not
 * been watched yet cannot be opened; without it (staff preview) every topic can.
 */
export default function TopicMarkers({ markers, time = 0, reached = null, complete = false, onSeek, title = 'Topics' }) {
  const hintId = useId();
  if (!markers?.length) return null;
  const now = currentMarker(markers, time);
  const open = (m) => reached === null || markerOpen(m, reached, complete);
  const locked = markers.some((m) => !open(m));
  return (
    <section className="vt-topics" aria-label={title}>
      <div className="vt-topics-h">
        <h3>{title}</h3>
        <span>{markers.length} topic{markers.length === 1 ? '' : 's'}</span>
      </div>
      {locked ? <p className="vt-hint" id={hintId}>You can open a topic after you have watched up to it.</p> : null}
      <ol className="vt-list">
        {markers.map((m, i) => (
          <li key={`${m.start}-${m.title}`}>
            <button
              type="button"
              className="vt-topic"
              aria-current={i === now ? 'true' : undefined}
              aria-disabled={open(m) ? undefined : 'true'}
              aria-describedby={open(m) ? undefined : hintId}
              onClick={() => { if (open(m)) onSeek?.(m.start); }}
            >
              <span className="vt-time">{formatClock(m.start)}</span>
              <span className="vt-title">{m.title}</span>
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
}
