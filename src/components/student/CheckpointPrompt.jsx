'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { Icon } from '@/components/student/ui';
import { eduVideoApi } from '@/lib/api/admin/eduVideo';
import { apiErrorMessage } from '@/lib/api/superadmin/http';

/**
 * The question shown where the lecture stops. Practice only: the server judges the answer and stores nothing,
 * and it can always be skipped. Arrow keys move between the options, Esc skips.
 */
export default function CheckpointPrompt({ jobId, checkpoint, onDone }) {
  const headId = useId();
  const boxRef = useRef(null);
  const [choice, setChoice] = useState(null);
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => { boxRef.current?.focus(); }, []);

  const check = async () => {
    if (choice === null || busy) return;
    setBusy(true);
    setError('');
    try {
      setResult(await eduVideoApi.answerCheckpoint(jobId, checkpoint.id, choice));
    } catch (err) {
      setError(err?.response?.status === 404
        ? 'This question is no longer available. Continue the lecture.'
        : apiErrorMessage(err, 'Could not check the answer. Try again or skip.'));
    } finally {
      setBusy(false);
    }
  };

  const onKey = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); onDone(); return; }
    if (!['ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowLeft'].includes(e.key) || e.target.getAttribute('role') !== 'radio' || result) return;
    e.preventDefault();
    const n = checkpoint.options.length;
    const step = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : n - 1;
    const next = ((choice ?? Number(e.target.dataset.i)) + step) % n;
    setChoice(next);
    boxRef.current?.querySelector(`[data-i="${next}"]`)?.focus();
  };

  return (
    <div ref={boxRef} className="vt-cp" role="dialog" aria-labelledby={headId} tabIndex={-1} onKeyDown={onKey}>
      <span className="vt-cp-over">Quick check · practice only, not scored</span>
      <h3 id={headId}>{checkpoint.question}</h3>
      <div className="vt-cp-options" role="radiogroup" aria-labelledby={headId}>
        {checkpoint.options.map((text, i) => {
          const right = result && i === result.correct_index;
          const wrong = result && i === choice && !result.correct;
          return (
            <button
              key={text}
              type="button"
              role="radio"
              data-i={i}
              aria-checked={choice === i}
              aria-disabled={result ? 'true' : undefined}
              tabIndex={(choice ?? 0) === i ? 0 : -1}
              className={`vt-cp-option${right ? ' is-right' : ''}${wrong ? ' is-wrong' : ''}`}
              onClick={() => { if (!result) setChoice(i); }}
            >
              <span>{text}</span>
              {right ? <small><Icon name="tick" size={16} /> Right answer</small> : null}
              {wrong ? <small><Icon name="x" size={16} /> Your answer</small> : null}
            </button>
          );
        })}
      </div>
      <div aria-live="polite" className="vt-cp-live">
        {result ? <p><b>{result.correct ? 'Correct.' : 'Not quite.'}</b> {result.explanation || ''}</p> : null}
        {error ? <p className="is-err">{error}</p> : null}
      </div>
      <div className="vt-cp-actions">
        {result ? (
          <button type="button" className="sd-btn sd-btn--amber" onClick={onDone}>Continue lecture</button>
        ) : (
          <>
            <button type="button" className="sd-btn sd-btn--ghost" onClick={onDone}>Skip</button>
            <button type="button" className="sd-btn sd-btn--teal" aria-disabled={choice === null || busy} onClick={check}>
              {busy ? 'Checking…' : 'Check answer'}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
