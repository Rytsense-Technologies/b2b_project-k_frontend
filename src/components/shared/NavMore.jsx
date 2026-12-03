'use client';

import { useEffect, useRef, useState } from 'react';

/** True while the list has links below the visible part. */
export function hasMoreBelow({ scrollTop, clientHeight, scrollHeight }) {
  return scrollHeight - clientHeight - scrollTop > 4;
}

/** Scroll cue for the sidebar (D-17). Put it right after the nav: it shows only while links sit below the fold. */
export default function NavMore() {
  const ref = useRef(null);
  const [more, setMore] = useState(false);

  useEffect(() => {
    const nav = ref.current?.previousElementSibling;
    if (!nav) return undefined;
    const update = () => setMore(hasMoreBelow(nav));
    update();
    nav.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update);
    ro?.observe(nav);
    return () => {
      nav.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
      ro?.disconnect();
    };
  }, []);

  // Mouse/touch help only: keyboard users reach every link with Tab, which scrolls it into view.
  return (
    <div ref={ref} aria-hidden="true">
      {more ? (
        <button
          type="button"
          className="nav-more"
          tabIndex={-1}
          onClick={() => ref.current?.previousElementSibling?.scrollBy({ top: 160, behavior: 'smooth' })}
        >
          <span>More</span>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M9 6l6 6-6 6" /></svg>
        </button>
      ) : null}
    </div>
  );
}
