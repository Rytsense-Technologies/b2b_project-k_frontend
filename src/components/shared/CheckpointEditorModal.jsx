'use client';

import { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import QuirriModal from '@/components/superadmin/QuirriModal';
import QuirriSelect from '@/components/superadmin/QuirriSelect';
import { Icon, SectionState } from '@/components/shared/module-ui';
import { eduVideoApi } from '@/lib/api/admin/eduVideo';
import { apiErrorMessage } from '@/lib/api/superadmin/http';
import { formatClock } from '@/lib/videoTimeline';

const EMPTY = { marker: '', question: '', options: ['', ''], correct: null, explanation: '' };
const LETTERS = ['A', 'B', 'C', 'D'];

/** HOD / Faculty: the practice questions a chapter video stops at. They are never part of the scored quiz. */
export default function CheckpointEditorModal({ job, onClose }) {
  const jobId = job?.job_id;
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [form, setForm] = useState(null); // { ...EMPTY, id, version }
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmId, setConfirmId] = useState(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setData(await eduVideoApi.checkpoints(jobId));
    } catch (err) {
      setError(err);
    }
  }, [jobId]);
  useEffect(() => { setData(null); load(); }, [load]);

  const markers = data?.markers || [];
  const items = data?.items || [];
  const places = markers.slice(1)
    .map((m, i) => ({ value: String(i + 1), label: `${formatClock(m.start)} · before “${m.title}”` }))
    .filter((p) => !items.some((q) => String(q.marker_index) === p.value && q.id !== form?.id));
  const full = items.length >= (data?.max || 10);

  const edit = (q) => {
    setFormError('');
    setForm({ id: q.id, version: q.version, marker: q.marker_index ? String(q.marker_index) : '', question: q.question, options: q.options, correct: q.correct_index, explanation: q.explanation || '' });
  };
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const setOption = (i, v) => set({ options: form.options.map((o, k) => (k === i ? v : o)) });

  const save = async () => {
    const options = form.options.map((o) => o.trim());
    if (!form.marker) { setFormError('Choose where the lecture stops.'); return; }
    if (!form.question.trim()) { setFormError('Write the question.'); return; }
    if (options.some((o) => !o)) { setFormError('Fill in every option, or remove the empty one.'); return; }
    if (form.correct === null || form.correct >= options.length) { setFormError('Choose the right answer.'); return; }
    setBusy(true);
    setFormError('');
    try {
      await eduVideoApi.saveCheckpoint(jobId, {
        id: form.id,
        version: form.version,
        marker_index: Number(form.marker),
        question: form.question.trim(),
        options,
        correct_index: form.correct,
        explanation: form.explanation.trim() || null,
      });
      toast.success('Practice question saved');
      setForm(null);
      await load();
    } catch (err) {
      setFormError(apiErrorMessage(err, 'Could not save the question.'));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (q) => {
    setBusy(true);
    try {
      await eduVideoApi.deleteCheckpoint(jobId, q.id, q.version);
      toast.success('Practice question deleted');
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Could not delete the question.'));
    } finally {
      setBusy(false);
      setConfirmId(null);
      await load();
    }
  };

  return (
    <QuirriModal
      open={Boolean(jobId)}
      onClose={onClose}
      title={form ? (form.id ? 'Edit practice question' : 'Add practice question') : 'Practice questions'}
      crumb={job?.chapter_title || undefined}
      busy={busy}
      footer={form ? (
        <>
          <button type="button" className="sd-btn sd-btn--ghost" onClick={() => setForm(null)} disabled={busy}>Back</button>
          <div className="right">
            <button type="button" className="sd-btn sd-btn--amber" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save question'}</button>
          </div>
        </>
      ) : (
        <>
          <button type="button" className="sd-btn sd-btn--ghost" onClick={onClose} disabled={busy}>Close</button>
          {markers.length > 1 && !full ? (
            <div className="right">
              <button type="button" className="sd-btn sd-btn--amber" onClick={() => { setFormError(''); setForm({ ...EMPTY }); }} disabled={busy}>
                <Icon name="plus" size={16} /> Add question
              </button>
            </div>
          ) : null}
        </>
      )}
    >
      <div className="un-form">
        {error ? (
          <SectionState tone="err" title="Could not load the questions" action={<button type="button" className="sd-btn sd-btn--ghost sd-btn--sm" onClick={load}>Try again</button>}>
            {apiErrorMessage(error, 'Try again.')}
          </SectionState>
        ) : null}
        {!data && !error ? <SectionState title="Loading…" /> : null}

        {data && !form ? (
          <>
            <p className="vt-hint">The lecture pauses and shows the question. Students can skip it. It is practice: it is not scored and not part of the chapter quiz.</p>
            {markers.length < 2 ? <SectionState title="This video has no topics to stop at">It was made before topics were added. Ask the College Admin to regenerate it.</SectionState> : null}
            {markers.length > 1 && !items.length ? <SectionState title="No practice questions yet">Add one to make students think at the end of a topic.</SectionState> : null}
            {items.length ? (
              <ul className="vt-items">
                {items.map((q) => (
                  <li key={q.id}>
                    <div>
                      <small>{q.marker_index ? `${formatClock(markers[q.marker_index].start)} · before “${markers[q.marker_index].title}”` : 'No place in this video'}</small>
                      <b>{q.question}</b>
                      <small>Answer: {q.options[q.correct_index]}</small>
                      {q.hidden === 'video_changed' ? <small className="vt-warn">Hidden: the video was made again. Edit it to choose a new place.</small> : null}
                      {q.hidden === 'in_quiz' ? <small className="vt-warn">Hidden: the chapter quiz now has this question. Edit or delete it.</small> : null}
                    </div>
                    <div className="vt-item-actions">
                      <button type="button" className="sd-btn sd-btn--ghost sd-btn--sm" onClick={() => edit(q)} disabled={busy || markers.length < 2} aria-label={`Edit ${q.question}`}><Icon name="edit" size={16} /> Edit</button>
                      {confirmId === q.id ? (
                        <button type="button" className="sd-btn sd-btn--danger sd-btn--sm" onClick={() => remove(q)} disabled={busy}>Confirm delete</button>
                      ) : (
                        <button type="button" className="sd-btn sd-btn--ghost sd-btn--sm" onClick={() => setConfirmId(q.id)} disabled={busy} aria-label={`Delete ${q.question}`}><Icon name="trash" size={16} /> Delete</button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            ) : null}
            {full ? <p className="vt-hint">A video can have at most {data.max} questions.</p> : null}
          </>
        ) : null}

        {form ? (
          <>
            {formError ? <SectionState tone="err" title={formError} /> : null}
            <div className="field">
              <span className="label">Stop the lecture at</span>
              <QuirriSelect ariaLabel="Stop the lecture at" value={form.marker} onChange={(e) => set({ marker: e.target.value })} placeholder="Choose a topic" options={places} />
            </div>
            <div className="field">
              <label htmlFor="vt-q">Question</label>
              <textarea id="vt-q" className="sd-input" rows={2} maxLength={300} value={form.question} onChange={(e) => set({ question: e.target.value })} />
            </div>
            {form.options.map((o, i) => (
              // eslint-disable-next-line react/no-array-index-key -- options have no identity of their own
              <div className="field" key={i}>
                <label htmlFor={`vt-o${i}`}>Option {LETTERS[i]}</label>
                <div className="vt-opt-row">
                  <input id={`vt-o${i}`} className="sd-input" maxLength={160} value={o} onChange={(e) => setOption(i, e.target.value)} />
                  {form.options.length > 2 ? (
                    <button
                      type="button"
                      className="sd-btn sd-btn--ghost sd-btn--sm"
                      aria-label={`Remove option ${LETTERS[i]}`}
                      onClick={() => set({ options: form.options.filter((_, k) => k !== i), correct: form.correct === i ? null : form.correct > i ? form.correct - 1 : form.correct })}
                    >
                      <Icon name="x" size={16} />
                    </button>
                  ) : null}
                </div>
              </div>
            ))}
            {form.options.length < 4 ? (
              <div><button type="button" className="sd-btn sd-btn--ghost sd-btn--sm" onClick={() => set({ options: [...form.options, ''] })}><Icon name="plus" size={16} /> Add option</button></div>
            ) : null}
            <div className="field">
              <span className="label" id="vt-right">Right answer</span>
              <div className="fa-correct" role="group" aria-labelledby="vt-right">
                {form.options.map((o, i) => (
                  <button key={LETTERS[i]} type="button" aria-pressed={form.correct === i} className={form.correct === i ? 'is-on' : ''} onClick={() => set({ correct: i })}>{LETTERS[i]}</button>
                ))}
              </div>
            </div>
            <div className="field">
              <label htmlFor="vt-e">Explanation (optional, shown after answering)</label>
              <textarea id="vt-e" className="sd-input" rows={2} maxLength={500} value={form.explanation} onChange={(e) => set({ explanation: e.target.value })} />
            </div>
          </>
        ) : null}
      </div>
    </QuirriModal>
  );
}
