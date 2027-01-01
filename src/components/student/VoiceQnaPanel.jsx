'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Room, RoomEvent, Track } from 'livekit-client';
import toast from 'react-hot-toast';
import { Icon, SectionState } from '@/components/student/ui';
import { callEndedReason, titleIfNotAQuestion, tutorLeftError, voiceQnaApi, voiceQnaCanRetry, voiceQnaErrorMessage } from '@/lib/api/voiceQna';
import { formatLivekitError, livekitUrlFromApi } from '@/lib/livekitUrl';
import { applyFieldFilter, FIELD_RULES } from '@/lib/validation';

/** POST /voice_qna/chat accepts 1 to 500 characters (FIELD_RULES.voiceQuestion). */
const TYPED_MAX = FIELD_RULES.voiceQuestion.max;
const SLOW_JOIN_MS = 15000;
const MIC_TIMEOUT_MS = 8000;
/** FE-10: transcript refresh during a live call (skipped while the tab is hidden or a load is running). */
const LIVE_POLL_MS = 12000;

/**
 * FE-03: ask for the microphone with a time limit. If the browser answers after the limit (the student
 * was slow to allow it), the late stream is stopped at once, so the recording light does not stay on.
 */
export function requestMicWithTimeout(getUserMedia, ms = MIC_TIMEOUT_MS) {
  let timer = null;
  let timedOut = false;
  const media = getUserMedia();
  media.then((stream) => {
    if (timedOut) stream?.getTracks?.().forEach((t) => t.stop());
  }, () => {});
  return Promise.race([
    media.finally(() => clearTimeout(timer)),
    new Promise((_, reject) => {
      timer = setTimeout(() => {
        timedOut = true;
        const timeout = new Error('Microphone timed out');
        timeout.name = 'TimeoutError';
        reject(timeout);
      }, ms);
    }),
  ]);
}

function formatWhen(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }).replace('Sept', 'Sep')} · ${d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }).toUpperCase()}`;
}

/**
 * Student voice tutor for one published chapter.
 * Answers come only from that chapter document (backend).
 */
export default function VoiceQnaPanel({
  jobId,
  chapterTitle = '',
  subjectName = '',
  chapters = null,
  onSelectChapter = null,
}) {
  const roomRef = useRef(null);
  const audioEls = useRef([]);
  const pollRef = useRef(null);
  const pollBusy = useRef(false);
  /** FE-04: bumped by every new call, by Cancel / End and by leaving the page; an older call's awaits stop when it changes. */
  const callSeq = useRef(0);
  const chatRef = useRef(null);
  const transcriptRef = useRef(null);
  /** The conversation the student chose last: an answer or a poll of another one must not pull them back. */
  const wantedRef = useRef(null);
  /** When true, the next turns update scrolls .sl-chat to the newest message. */
  const stickChatRef = useRef(true);
  /** Force one scroll after opening a conversation or sending a typed question. */
  const forceChatScrollRef = useRef(false);

  const [phase, setPhase] = useState('idle'); // idle | connecting | live
  // { kind: 'mic'|'http'|'audio', title, message, retry, detail? }
  const [callError, setCallError] = useState(null);
  const [lastStart, setLastStart] = useState({});
  const [needsAudioUnlock, setNeedsAudioUnlock] = useState(false);
  const [tutorJoined, setTutorJoined] = useState(false);
  /** LiveKit local mic off — student toggle; every new call starts unmuted (D-77). */
  const [micMuted, setMicMuted] = useState(false);
  const [conversationId, setConversationId] = useState(null);

  const [listLoading, setListLoading] = useState(false);
  const [listError, setListError] = useState('');
  const [conversations, setConversations] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [detail, setDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);

  // Type instead of speak: same tutor, same conversation (POST /voice_qna/chat).
  const [typeChosen, setTypeChosen] = useState(false);
  const [slowJoin, setSlowJoin] = useState(false);
  const [typed, setTyped] = useState('');
  const [typeBusy, setTypeBusy] = useState(false);
  const [typeError, setTypeError] = useState('');

  const [renaming, setRenaming] = useState(null); // { id, value }
  const renameCancelled = useRef(false);
  // Keyboard users land back on the control that opened the input or box.
  const renameFocusId = useRef(null);
  const focusTypeBox = useRef(false);

  const detachAudio = useCallback(() => {
    audioEls.current.forEach((el) => {
      try { el.remove(); } catch { /* ignore */ }
    });
    audioEls.current = [];
  }, []);

  const disconnectRoom = useCallback(async () => {
    clearInterval(pollRef.current);
    pollRef.current = null;
    const room = roomRef.current;
    roomRef.current = null;
    detachAudio();
    if (room) {
      try { await room.disconnect(); } catch { /* ignore */ }
    }
  }, [detachAudio]);

  useEffect(() => {
    // Leaving / closing the page ends the call (the backend marks the
    // conversation ended from LiveKit's webhook).
    const onLeave = () => { roomRef.current?.disconnect(); };
    window.addEventListener('pagehide', onLeave);
    return () => {
      callSeq.current += 1; // FE-04: a call still being set up must not go live on a closed page
      window.removeEventListener('pagehide', onLeave);
      disconnectRoom();
    };
  }, [disconnectRoom]);

  const loadList = useCallback(async () => {
    setListLoading(true);
    setListError('');
    try {
      const rows = await voiceQnaApi.list();
      setConversations(Array.isArray(rows) ? rows : []);
    } catch (err) {
      setConversations([]);
      // 401/403 = no history access for this session — show the empty state, not an error.
      if (err?.status === 401 || err?.status === 403) {
        setListError('');
      } else {
        setListError(err?.message || 'Could not load past doubts.');
      }
    } finally {
      setListLoading(false);
    }
  }, []);

  const loadDetail = useCallback(async (id, { quiet = false, scrollToEnd = false } = {}) => {
    if (!id) return;
    if (!quiet) wantedRef.current = id;
    if (wantedRef.current !== id) return;
    if (!quiet) setDetailLoading(true);
    if (scrollToEnd) forceChatScrollRef.current = true;
    try {
      const data = await voiceQnaApi.get(id);
      if (wantedRef.current !== id) return;
      setDetail(data);
      setSelectedId(id);
    } catch (err) {
      if (!quiet && wantedRef.current === id) {
        setDetail(null);
        toast.error(err?.message || 'Could not open this conversation.');
      }
    } finally {
      if (!quiet && wantedRef.current === id) setDetailLoading(false);
    }
  }, []);

  useEffect(() => {
    loadList();
  }, [loadList, jobId]);

  // Another chapter was chosen: a question typed now starts a conversation about that chapter.
  useEffect(() => {
    wantedRef.current = null;
    setDetailLoading(false);
    setSelectedId(null);
    setDetail(null);
    setConversationId(null);
  }, [jobId]);

  // The tutor is slow to join: offer typing instead of a silent wait.
  const waitingForTutor = phase === 'connecting' || (phase === 'live' && !tutorJoined);
  useEffect(() => {
    if (!waitingForTutor) {
      setSlowJoin(false);
      return undefined;
    }
    const t = setTimeout(() => setSlowJoin(true), SLOW_JOIN_MS);
    return () => clearTimeout(t);
  }, [waitingForTutor]);

  const attachTrack = useCallback((track) => {
    if (track.kind !== Track.Kind.Audio) return;
    const el = track.attach();
    el.autoplay = true;
    el.setAttribute('data-voice-qna', '1');
    document.body.appendChild(el);
    audioEls.current.push(el);
    setTutorJoined(true);
  }, []);

  const failCall = async (error) => {
    await disconnectRoom();
    setPhase('idle');
    setNeedsAudioUnlock(false);
    setMicMuted(false);
    setCallError(error);
    // An ended call (silence) is information, not a failure.
    if (error.kind === 'idle') toast(error.message);
    else toast.error(error.message);
  };

  const startCall = async ({ resumeId } = {}) => {
    const targetJob = resumeId ? null : jobId;
    const viewing = resumeId || wantedRef.current;
    if (!resumeId && !targetJob) {
      toast.error('Choose a chapter before asking a doubt.');
      return;
    }
    setCallError(null);
    setNeedsAudioUnlock(false);
    setMicMuted(false);
    setPhase('connecting');
    setTutorJoined(false);
    setLastStart({ resumeId });
    callSeq.current += 1;
    const seq = callSeq.current;
    const current = () => callSeq.current === seq;
    await disconnectRoom();

    // 1) Microphone permission first, so "denied" is reported as exactly that.
    try {
      const probe = await requestMicWithTimeout(() => navigator.mediaDevices.getUserMedia({ audio: true }));
      probe.getTracks().forEach((t) => t.stop());
    } catch (err) {
      if (!current()) return;
      const denied = err?.name === 'NotAllowedError' || err?.name === 'SecurityError';
      const timedOut = err?.name === 'TimeoutError';
      await failCall({
        kind: 'mic',
        title: denied ? 'Microphone access is blocked' : timedOut ? 'Microphone did not respond' : 'No microphone found',
        message: denied
          ? 'Allow microphone access for this site in your browser, then try again.'
          : timedOut
            ? 'The browser did not return a microphone in time. Allow access if asked, then try again.'
            : 'Connect a microphone and try again.',
        retry: true,
      });
      return;
    }

    // 2) The HTTP call - a backend / voice-server problem or the chapter not ready.
    let ticket;
    try {
      if (!current()) return;
      ticket = await voiceQnaApi.start(resumeId ? { conversationId: resumeId } : { jobId: targetJob });
    } catch (err) {
      if (!current()) return;
      const status = err?.status;
      await failCall({
        kind: 'http',
        title: 'Could not start voice Q&A',
        message: status ? voiceQnaErrorMessage(status, err.data) : (err?.message || 'Voice assistant is unavailable. Try again later.'),
        retry: status ? voiceQnaCanRetry(status, err.data) : true,
      });
      return;
    }

    // 3) The call succeeded but the audio connection (LiveKit) failed -
    //    a browser <-> LiveKit network/microphone problem, not the backend.
    if (!current()) return;
    const id = ticket?.conversation_id;
    setConversationId(id);
    if (wantedRef.current === viewing) {
      wantedRef.current = id;
      setSelectedId(id);
    }
    const url = livekitUrlFromApi(ticket.livekit_url);
    try {
      const room = new Room();
      roomRef.current = room;
      room.on(RoomEvent.TrackSubscribed, (track) => attachTrack(track));
      room.on(RoomEvent.ParticipantConnected, () => setTutorJoined(true));
      // The tutor (agent) leaving mid-call - e.g. the speech service failed -
      // must not leave the student "talking" to an empty room.
      // The tutor says why it is leaving (call_ended data message) just before it goes (D-74).
      let endReason = null;
      room.on(RoomEvent.DataReceived, (payload, _participant, _kind, topic) => {
        endReason = callEndedReason(payload, topic) || endReason;
      });
      room.on(RoomEvent.ParticipantDisconnected, () => {
        if (roomRef.current !== room || room.remoteParticipants.size > 0) return;
        const error = tutorLeftError(endReason);
        if (error) failCall(error);
        else disconnectRoom(); // a normal end of the call (goodbye, silence, time limit)
      });
      room.on(RoomEvent.AudioPlaybackStatusChanged, () => setNeedsAudioUnlock(!room.canPlaybackAudio));
      room.on(RoomEvent.Disconnected, () => {
        if (!current()) return; // FE-04: page left or a newer call started - nothing of this call to update
        setPhase('idle');
        setTutorJoined(false);
        setNeedsAudioUnlock(false);
        setMicMuted(false);
        detachAudio();
        roomRef.current = null;
        loadList();
        if (id) loadDetail(id, { quiet: true });
      });
      await room.connect(url, ticket.livekit_token);
      if (!current()) { // FE-04: left (or started another call) while connecting
        room.disconnect().catch(() => {});
        return;
      }
      await room.localParticipant.setMicrophoneEnabled(true);
      if (!current()) {
        room.disconnect().catch(() => {});
        return;
      }
      setMicMuted(false);
      setNeedsAudioUnlock(!room.canPlaybackAudio);
      setPhase('live');
      if (id) {
        loadDetail(id, { quiet: true, scrollToEnd: true });
        clearInterval(pollRef.current);
        pollRef.current = setInterval(() => {
          if (document.hidden || pollBusy.current) return; // FE-10: no stacked or hidden-tab requests
          pollBusy.current = true;
          loadDetail(id, { quiet: true }).finally(() => { pollBusy.current = false; });
        }, LIVE_POLL_MS);
      }
      loadList();
    } catch (err) {
      if (!current()) return;
      console.error('[voice_qna] LiveKit connection failed:', url, err?.message || err);
      await failCall({
        kind: 'audio',
        title: 'Could not connect audio',
        message: 'Could not connect audio. Check your network and microphone.',
        detail: formatLivekitError(err, url),
        retry: true,
      });
    }
  };

  const unlockAudio = async () => {
    try {
      await roomRef.current?.startAudio();
      setNeedsAudioUnlock(!roomRef.current?.canPlaybackAudio);
    } catch {
      toast.error('Audio is still blocked. Click again or check the site sound settings.');
    }
  };

  const hangUp = async () => {
    callSeq.current += 1; // FE-04: Cancel while connecting - the call still being set up must stop, not join later
    await disconnectRoom();
    setPhase('idle');
    setTutorJoined(false);
    setNeedsAudioUnlock(false);
    setMicMuted(false);
    await loadList();
    if (conversationId) loadDetail(conversationId, { quiet: true });
  };

  const toggleMute = async () => {
    const room = roomRef.current;
    if (!room || phase !== 'live') return;
    const nextMuted = !micMuted;
    try {
      await room.localParticipant.setMicrophoneEnabled(!nextMuted);
      setMicMuted(nextMuted);
    } catch {
      toast.error(nextMuted ? 'Could not mute the microphone.' : 'Could not unmute the microphone.');
    }
  };

  const removeConversation = async (id) => {
    try {
      await voiceQnaApi.remove(id);
      if (wantedRef.current === id) wantedRef.current = null;
      if (selectedId === id) {
        setSelectedId(null);
        setDetail(null);
      }
      if (conversationId === id) setConversationId(null);
      setConfirmDeleteId(null);
      toast.success('Conversation deleted.');
      await loadList();
    } catch (err) {
      toast.error(err?.message || 'Could not delete this conversation.');
    }
  };

  const sendTyped = async (e) => {
    e.preventDefault();
    const text = typed.trim();
    // The conversation on screen, not the last one that was spoken or typed in.
    const target = selectedId || conversationId;
    if (!text || typeBusy || (!target && !jobId)) return;
    setTypeBusy(true);
    setTypeError('');
    const asked = wantedRef.current;
    try {
      const reply = await voiceQnaApi.chat({ jobId, conversationId: target, text });
      setTyped('');
      loadList();
      if (wantedRef.current !== asked) return; // another conversation was opened meanwhile: stay there
      wantedRef.current = reply.conversation_id;
      setConversationId(reply.conversation_id);
      await loadDetail(reply.conversation_id, { quiet: true, scrollToEnd: true });
    } catch (err) {
      const message = err?.message || 'The tutor could not answer right now. Please try again.';
      if (wantedRef.current === asked) setTypeError(message);
      else toast.error(message);
    } finally {
      setTypeBusy(false);
    }
  };

  const saveRename = async () => {
    const edit = renaming;
    setRenaming(null);
    if (!edit || renameCancelled.current) {
      renameCancelled.current = false;
      return;
    }
    try {
      const row = await voiceQnaApi.rename(edit.id, edit.value);
      setConversations((prev) => prev.map((c) => (c.id === edit.id ? { ...c, title: row?.title ?? c.title } : c)));
      setDetail((prev) => (prev?.id === edit.id ? { ...prev, title: row?.title ?? prev.title } : prev));
    } catch (err) {
      toast.error(err?.message || 'Could not rename this conversation.');
    }
  };

  useEffect(() => {
    if (renaming || !renameFocusId.current) return;
    document.getElementById(`sl-rename-btn-${renameFocusId.current}`)?.focus();
    renameFocusId.current = null;
  }, [renaming]);

  const turns = Array.isArray(detail?.turns) ? detail.turns : [];
  // D-76: an unnamed conversation is titled with its first question, which the bubble below already shows.
  const headingTitle = titleIfNotAQuestion(detail?.title, turns);
  // Sessions where nothing was asked add noise - hide them (older API
  // responses without `has_questions` keep everything).
  const shownConversations = conversations.filter((c) => c.has_questions !== false || c.id === selectedId);

  // Keep .sl-chat pinned to the newest message unless the student scrolled up to read history.
  // Quiet polls during a live call must not yank the scroll position.
  useEffect(() => {
    const el = chatRef.current;
    if (!el || !turns.length) return;
    const force = forceChatScrollRef.current;
    forceChatScrollRef.current = false;
    if (force || stickChatRef.current) {
      el.scrollTop = el.scrollHeight;
      stickChatRef.current = true;
    }
    // Opening a conversation or sending a question brings the reply and the input into view together (D-38).
    if (force) transcriptRef.current?.scrollIntoView?.({ block: 'end' });
  }, [turns, selectedId, detail?.id]);

  // A failed send keeps the message, the box and Send on screen together.
  useEffect(() => {
    if (typeError) transcriptRef.current?.scrollIntoView?.({ block: 'end' });
  }, [typeError]);

  const onChatScroll = () => {
    const el = chatRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    stickChatRef.current = distanceFromBottom < 48;
  };
  const statusLabel = phase === 'connecting'
    ? 'Connecting'
    : phase === 'live' && micMuted
      ? 'Microphone is off'
      : phase === 'live' && tutorJoined
        ? 'Listening'
        : phase === 'live'
          ? 'Waiting for tutor'
          : 'Ready';

  const isLive = phase === 'live';
  const isConnecting = phase === 'connecting';
  // Hidden while a call is really running: the live tutor does not see typed messages.
  // Always there under an open conversation, so a follow-up never needs a trip back up the page (D-38).
  const showTypeBox = !(isLive && tutorJoined)
    && (typeChosen || slowJoin || Boolean(callError) || (phase === 'idle' && turns.length > 0));

  useEffect(() => {
    if (!showTypeBox) return;
    // The box can open by itself (voice failed, tutor slow to join): keep it on screen under the last reply.
    if (turns.length || focusTypeBox.current) transcriptRef.current?.scrollIntoView?.({ block: 'end' });
    if (!focusTypeBox.current) return;
    focusTypeBox.current = false;
    document.getElementById('sl-type-q')?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the box appears
  }, [showTypeBox]);

  return (
    <div className="voice-qna sl-tutor">
      <section className="sl-card sl-history" aria-labelledby="sl-hist-h">
        <div className="sl-card-h sl-card-h--stack">
          <h3 id="sl-hist-h">Session history</h3>
          <span>{listLoading ? 'Loading…' : `${shownConversations.length} saved session${shownConversations.length === 1 ? '' : 's'}`}</span>
        </div>
        {listError ? <SectionState tone="err" title="Could not load past sessions">{listError}</SectionState> : null}
        {!listLoading && !shownConversations.length && !listError ? (
          <div className="sl-empty sl-empty--plain">
            <span className="sl-empty-ic" aria-hidden="true"><Icon name="doc" size={26} /></span>
            <b>No past questions yet</b>
            <p>Your past questions appear here after your first session.</p>
          </div>
        ) : null}
        {shownConversations.length ? (
          <ul className="sl-sessions">
            {shownConversations.map((row) => {
              const active = row.id === selectedId;
              return (
                <li key={row.id} className={`sl-session${active ? ' is-active' : ''}`}>
                  {renaming?.id === row.id ? (
                    <div className="field">
                      <label htmlFor={`sl-rename-${row.id}`}>Conversation name</label>
                      <input
                        id={`sl-rename-${row.id}`}
                        value={renaming.value}
                        maxLength={FIELD_RULES.conversationTitle.max}
                        // eslint-disable-next-line jsx-a11y/no-autofocus
                        autoFocus
                        onChange={(e) => setRenaming({
                          id: row.id,
                          value: applyFieldFilter('conversationTitle', e.target.value, renaming.value),
                        })}
                        onBlur={saveRename}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            // D-74: without this the same Enter press also "clicks" the rename button that receives
                            // focus after saving, so the edit box opened again straight away.
                            e.preventDefault();
                            renameFocusId.current = row.id;
                            e.currentTarget.blur();
                          }
                          if (e.key === 'Escape') {
                            renameFocusId.current = row.id;
                            renameCancelled.current = true;
                            e.currentTarget.blur();
                          }
                        }}
                      />
                      <div className="hint">Enter saves, Esc cancels. Leave it empty for the automatic name.</div>
                    </div>
                  ) : (
                    <button type="button" className="sl-session-open" onClick={() => loadDetail(row.id, { scrollToEnd: true })} aria-pressed={active}>
                      <b>{row.title || 'New conversation'}</b>
                      <small>
                        {row.document_title || 'Chapter'}
                        {row.started_at ? ` · ${formatWhen(row.started_at)}` : ''}
                      </small>
                    </button>
                  )}
                  <div className="sl-session-actions">
                    <button
                      type="button"
                      className="sd-btn sd-btn--outline sd-btn--sm"
                      onClick={() => {
                        // Pin transcript to newest immediately; quiet polls still honour stick-to-bottom.
                        loadDetail(row.id, { scrollToEnd: true });
                        startCall({ resumeId: row.id });
                      }}
                      disabled={phase !== 'idle'}
                    >
                      Continue
                    </button>
                    <button
                      type="button"
                      id={`sl-rename-btn-${row.id}`}
                      className="sd-btn sd-btn--ghost sd-btn--sm"
                      onClick={() => setRenaming({ id: row.id, value: row.title || '' })}
                      aria-label={`Rename ${row.title || 'conversation'}`}
                    >
                      <Icon name="edit" size={14} />
                    </button>
                    {confirmDeleteId === row.id ? (
                      <button type="button" className="sd-btn sd-btn--danger sd-btn--sm" onClick={() => removeConversation(row.id)}>
                        Confirm delete
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="sd-btn sd-btn--ghost sd-btn--sm"
                        onClick={() => setConfirmDeleteId(row.id)}
                        aria-label={`Delete ${row.title || 'conversation'}`}
                      >
                        <Icon name="trash" size={14} />
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        ) : null}
      </section>

      <div className="sl-tutor-main">
        {/* JSX order (not CSS order): voice → transcript → ask — matches keyboard / screen reader. */}
        <section
          className={`sl-card sl-voice${turns.length ? ' is-compact' : ''}`}
          aria-labelledby="sl-voice-h"
        >
          <div className="sl-voice-bar">
            <span className="sl-inline">
              <Icon name="bookOpen" size={18} />
              {/* One text node so the subject wraps after the title on phones (not a second column). */}
              <span>{chapterTitle || 'Choose a chapter'}{subjectName ? <span className="sl-muted"> · {subjectName}</span> : null}</span>
            </span>
            <span className={`sl-live${isLive ? ' is-live' : ''}${isConnecting ? ' is-connecting' : ''}`}>
              <i aria-hidden="true" /> {statusLabel}
            </span>
          </div>

          {Array.isArray(chapters) && chapters.length > 1 && typeof onSelectChapter === 'function' ? (
            <div className="sl-chapter-pick" role="group" aria-label="Choose the chapter to ask about">
              <span>Asking about</span>
              {chapters.map((c) => (
                <button
                  key={c.job_id}
                  type="button"
                  className={`sl-pickbtn${c.job_id === jobId ? ' is-active' : ''}`}
                  aria-pressed={c.job_id === jobId}
                  disabled={phase !== 'idle'}
                  onClick={() => onSelectChapter(c.job_id)}
                >
                  {c.chapter_title || 'Untitled chapter'}
                </button>
              ))}
            </div>
          ) : null}

          <div className="sl-voice-body">
            <h2 id="sl-voice-h">
              {isLive
                ? (micMuted
                  ? 'Microphone is off'
                  : tutorJoined
                    ? 'I’m listening — ask your question'
                    : 'Connecting you to your tutor…')
                : 'What would you like to understand?'}
            </h2>
            {turns.length ? null : (
              <p>{isLive ? 'Speak naturally. If you stay silent for a while, the call ends.' : 'Ask a question about this chapter using your voice.'}</p>
            )}
            <span className={`sl-orb${isLive && !micMuted ? ' is-live' : ''}${isConnecting ? ' is-connecting' : ''}${isLive && micMuted ? ' is-muted' : ''}`} aria-hidden="true">
              <span><Icon name={isLive && micMuted ? 'micOff' : 'mic'} size={turns.length ? 26 : 34} /></span>
            </span>
            {isLive || isConnecting ? (
              <div className="sl-voice-actions">
                {isLive ? (
                  <button
                    type="button"
                    className="sd-btn sd-btn--outline"
                    onClick={toggleMute}
                    aria-pressed={micMuted}
                    aria-label={micMuted ? 'Unmute mic' : 'Mute mic'}
                  >
                    <Icon name={micMuted ? 'micOff' : 'mic'} size={18} /> {micMuted ? 'Unmute mic' : 'Mute mic'}
                  </button>
                ) : null}
                <button type="button" className="sd-btn sd-btn--outline" onClick={hangUp}>
                  <Icon name="phone" size={18} /> {isConnecting ? 'Cancel' : 'End session'}
                </button>
              </div>
            ) : (
              <button type="button" className={`sd-btn sd-btn--amber${turns.length ? '' : ' sd-btn--lg'}`} onClick={() => startCall()} disabled={!jobId}>
                Start voice session
              </button>
            )}
            {isLive ? (
              <p className="sl-voice-hint">Mute the mic when there is noise or other people talking around you. Muting your speaker does not mute the mic. The session ends if you stay silent too long.</p>
            ) : null}
            <p className="sl-voice-langs"><Icon name="chat" size={18} /> Speaks English, Tamil and Tanglish</p>
            {!showTypeBox && !isLive ? (
              <button type="button" className="sd-btn sd-btn--ghost sd-btn--sm" onClick={() => { focusTypeBox.current = true; setTypeChosen(true); }} disabled={!jobId}>
                Type instead
              </button>
            ) : null}
          </div>

          {isLive && needsAudioUnlock ? (
            <div className="sl-audio-unlock" role="status">
              <span><Icon name="info" size={18} /> Your browser paused the tutor&apos;s audio.</span>
              <button type="button" className="sd-btn sd-btn--outline sd-btn--sm" onClick={unlockAudio}>Enable audio</button>
            </div>
          ) : null}

          {callError ? (
            <SectionState
              tone={callError.kind === 'idle' ? undefined : 'err'}
              title={callError.title}
              action={callError.retry && phase === 'idle' ? (
                <button type="button" className="sd-btn sd-btn--outline sd-btn--sm" onClick={() => startCall(lastStart)}>
                  <Icon name="refresh" size={14} /> Retry
                </button>
              ) : null}
            >
              {callError.message}
            </SectionState>
          ) : null}

          <p className="sl-scope">
            <Icon name="info" size={20} />
            <span><b>Answers are based only on this chapter’s material.</b>The tutor cannot answer outside this document.</span>
          </p>
        </section>

        <section ref={transcriptRef} className="sl-card sl-transcript" aria-labelledby="sl-tr-h">
          <div className="sl-card-h">
            <h3 id="sl-tr-h" className="sl-inline"><Icon name="doc" size={18} /> Transcript{headingTitle ? <span className="sl-muted"> · {headingTitle}</span> : null}</h3>
          </div>
          <div className="sl-chat" ref={chatRef} onScroll={onChatScroll} aria-live="polite">
            {detailLoading ? <SectionState title="Loading transcript…" /> : null}
            {!detailLoading && !turns.length ? (
              <p className="sl-dashed"><Icon name="doc" size={22} /> {isLive ? 'Your questions and answers appear here as they are saved.' : 'Your conversation will appear here once a session begins.'}</p>
            ) : null}
            {turns.map((turn) => (
              <div key={turn.turn_number || turn.created_at} className="sl-turn">
                <div className="sl-bubble sl-bubble--me">{turn.question || '—'}</div>
                <div className="sl-bubble sl-bubble--ai">
                  {turn.answer || '—'}
                  {turn.detected_language ? <small>{turn.detected_language}</small> : null}
                </div>
              </div>
            ))}
          </div>

          {showTypeBox ? (
            <form className="sl-ask" onSubmit={sendTyped}>
              <div className="field">
                <label htmlFor="sl-type-q">Type your question</label>
                <textarea
                  id="sl-type-q"
                  rows={turns.length ? 2 : 3}
                  maxLength={TYPED_MAX}
                  value={typed}
                  readOnly={typeBusy}
                  onChange={(e) => setTyped(applyFieldFilter('voiceQuestion', e.target.value, typed))}
                />
                {typeError ? <div className="hint sl-ask-err" role="alert">{typeError}</div> : <div className="hint">{slowJoin ? 'The tutor is taking a while to join. You can type here meanwhile.' : `Up to ${TYPED_MAX} characters.`}</div>}
              </div>
              <button type="submit" className="sd-btn sd-btn--teal" aria-disabled={typeBusy || !typed.trim() || (!jobId && !selectedId && !conversationId)}>
                <Icon name="send" size={16} /> {typeBusy ? 'Waiting for the tutor…' : 'Send question'}
              </button>
            </form>
          ) : null}
        </section>
      </div>
    </div>
  );
}
