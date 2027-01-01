---
type: Flow
title: "Voice tutor (classroom Q&A)"
description: "Student asks about the current lecture in English or Tamil; type-instead when voice is blocked or slow."
tags: [flow, student, voice]
status: stable
sources:
  - resource: "src/components/student/VoiceQnaPanel.jsx"
  - resource: "b2b_projectk/app/voice_qna"
generated:
  by: cursor-agent
  at: "2026-11-02"
---
# Steps
1. Student is on a chapter in My subjects. `POST /voice_qna/conversation` starts a LiveKit session for that lesson (or `?conversation_id=` to continue).
2. Agent: Sarvam STT/TTS (`bulbul:v3` / speaker `shreya`) with Deepgram / OpenAI fallback. Run the worker on `LIVEKIT_AGENT_HTTP_PORT=8082`. A retired Sarvam model or missing key stops the **agent**; the API then 502s and the panel shows “Voice assistant is unavailable”.
3. Student can hang up, also while the call is still connecting: Cancel stops the setup, so no room is joined afterwards (FE-04). `call_ended` with `student_goodbye` (or `time_limit`) is a normal end, no error shown. `idle_timeout` (about 20 s of silence: 10 s, a spoken reminder, 10 s more; muted time counts) says "The call ended because we didn’t hear you. Check your microphone and start again." with Start again (not "The tutor left the session"). `service_error` / `startup_failed` offers Retry + type-instead. `service_unavailable` (speech account out of credits) says the tutor is unavailable now and offers typing, and raises the provider-credits ops alert (D-13). A tutor that leaves without a reason shows "The tutor left the session" (D-74).
   - Start refused with 503 (no tutor worker took the call): the panel shows the API's own sentence ("... or type your question instead"); 500/502 and proxy HTML pages keep "Voice assistant is unavailable" (D-74).
   - The tutor worker counts only its OWN load (its processes' CPU, or calls / `VOICE_AGENT_MAX_CALLS`, default 8) against `VOICE_AGENT_LOAD_THRESHOLD` (default 0.95). livekit's default (whole-server CPU, 0.7) refused every call while a video was rendering on the same server (D-74).
   - While live, **Mute mic / Unmute mic** toggles `localParticipant.setMicrophoneEnabled` (D-77, D-79); the state changes only after that succeeds, a failure is a toast. Muted: badge and heading say “Microphone is off”, the orb shows a crossed mic, `aria-pressed`. Hint: muting the speaker does not mute the mic; the session ends after a long silence (muted time counts). Every new call, an ended call and a tutor that leaves reset it to unmuted. The tutor ignores coughs and "hmm" and answers unsupported-language speech with "Sorry, I didn’t catch that" (backend, D-77 / D-79).
4. **Type-instead** `POST /voice_qna/chat` `{text}` (1–500 chars) when the mic is blocked, join is slow (~15 s), the call fails, or the student prefers typing. Hidden while a live tutor has joined. Typed turns are not seen by the live agent; a text-started conversation is saved as `ended` and can continue by voice with `conversation_id`.
5. Rename: `PATCH /voice_qna/conversations/{id}`. Empty title restores the automatic name. List is student-wide; the panel shows only this chapter (`document_title` ↔ `source_filename`) and hides silent calls. The Transcript heading adds the conversation's name only when the student renamed it: an automatic title (the first question, cut at ~60 characters, compared ignoring case and a trailing …) is left out, because the question bubble shows it (D-76). Session history always shows the title.

# Notes
This is **not** the AI interview module (that is off). Lesson ingestion retries via `ingestion_worker`. Auth: voice bearer **or** the platform login cookie.

# Related
[Voice Q&A API](/api/voice-qna.md) · [Student learning](/flows/student-learning.md) · [Q&A demand](/metrics/qa-demand.md)
