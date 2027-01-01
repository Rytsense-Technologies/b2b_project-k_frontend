# Log

## 2027-01-01
- HOD / Faculty videos with an API that has no `with_counts`: the four tab counts are asked once per search and reused when switching tab or page; a publish, unpublish, edit or timed reload asks again. A failed count no longer hides the list.
- Client re-test of the code review (FE-01, 02, 04, 05, 07, 08, 12). Needs the API change of the same day; with an older API every page falls back to more requests, not to missing data.
- FE-01 / FE-02 ([edu-video API](/api/edu-video.md)): live job lists send ONE request for all generating videos every 10 s (`GET /edu_video/jobs?job_ids=…`, was one per video every 5 s). College Admin Content never reloads its whole list on a timer: nothing is sent while nothing generates, and coming back to the tab reloads a list older than 60 s. HOD / Faculty videos get the tab counts and "Review next" in the list request (`with_counts=true`) and reload that one page every 2 minutes when idle, or when a video finishes.
- FE-04 ([voice tutor](/flows/voice-tutor.md)): Cancel while connecting stops the call being set up.
- FE-05: Super Admin dashboard, notifications and health refresh on tab focus only when their data is 60 s old (focus a few seconds after loading used to fetch everything again).
- FE-07 ([watch progress](/tables/video-watch-progress.md)): no heartbeat while the lecture is paused; pausing, or leaving the chapter, saves the position once. After a skip ahead the re-watched part is reported until the server has counted it.
- FE-08 ([MCQ API](/api/mcq.md)): `GET /mcq/my-attempts` also returns `open_job_ids`, so student pages make no request per watched chapter; the quiz page asks at most once on returning to the tab.
- FE-12 ([sign-in](/flows/sign-in.md)): the browser's own 15-minute lockout is removed; only the server limits wrong passwords.

## 2026-12-07
- Backend `arun_master_24082026` now equals `dev` (afb9633): the backend team merged our 3 Dec handoff into dev and added follow-the-PPT mode, deck check, D-77 / D-79 voice filtering and a Tamil tutor model.
- Video players (D-68 / D-37): the student page, the preview window and the new-tab player share `components/shared/VideoCaptions.jsx`: captions track only when `GET /edu_video/captions/{id}` is 200, off by default, "Show captions" / "Hide captions" following the player menu; with captions on, the current caption's words sit under the video with the spoken word highlighted (`GET /captions/{id}/words`, estimates, not for seeking or progress; the video's own caption line is hidden then, except in full screen; on 404 captions work as before); a Show transcript panel lists the phrases from the loaded track (no second download), marks the spoken one, jumps on click, scrolls only inside itself. Students cannot jump past what they watched ("Watch up to here to unlock") until the lecture is complete; staff can. The new-tab player also shows topics. A topic picked before the lecture starts starts it and jumps once it has loaded.
- Voice tutor: `idle_timeout` explains the silence end (D-74 follow-up); "If you stay silent for a while, the call ends."; Mute mic / Unmute mic with the noise hint (D-79); Transcript heading hides an automatic title (D-76).
- D-75: the upload box says "PDF: maximum 100 pages. When uploading several documents, maximum 100 pages in total."; a 413 without the API's sentence shows "The file is too large."
- D-70: MCQ review with no chapters uses the full width (the 32% list column applied to the single panel too).

## 2026-12-03
- D-76 / D-77 (Voice Q&A panel): Transcript heading is “Transcript” only (title stays in Session history). Live call shows Mute/Unmute via LiveKit `setMicrophoneEnabled`; status “Microphone is off” while muted; idle timeout still applies while muted; new calls start unmuted ([voice tutor](/flows/voice-tutor.md)).
- Merged the AI team's dev commits of 3 Dec (f229ec8): D-72 a presentation's straight flowcharts (boxes joined by connectors) become flow slides, a presentation shows 4 to 6 pictures a chapter and 20 in a video, and the uploader is told how many were left out; a logo grouped onto every slide is taken once. D-73 slide text holding a line break is drawn, and a failed video names its slide numbers.
- Report (2) D-74 (AI tutor session history): a long saved name (up to 120 characters, also one long word) wraps inside the card; the transcript heading cuts it to one line with an ellipsis; Enter in the rename box saves without reopening it.
- Report (2) D-75 (AI team on dev, 3 Dec): a NEW chapter upload is capped at 100 PDF pages per file and 100 pages per chapter in total (a video is at most 30 minutes; with 50 MB and 10 files; documents already stored are still read up to 500 pages by quizzes and the voice tutor); the upload box states the page limit and a refused long PDF shows the API's own sentence instead of the 50 MB message.

## 2026-12-02
- Frontend adapted to the merged backend: D-26 e-mail change is a request for activated accounts (`pending_email`, Settings confirm with code + password, then sign-in again), see [users API](/api/users.md) and [sign-in](/flows/sign-in.md); university location sentences ("… cannot be removed.", "Add the … as well.", state / district / pincode mismatch) and the phone sentence show on their fields; publish without a chapter (409 NEEDS_CHAPTER) shows the API sentence and opens Link chapter on the Faculty / HOD videos page; the Platform health uptime tile adds "N gaps, M minutes missing" (30 days). No form sends a typed university / college / department / programme code and `GET /codes/next` stays unused (D-08 "Assigned on save").
- D-72 (cheap parts): a table whose cells hold code (`int x = 5;`, `List<String>`) is a table slide (a program line cut at a ` | ` operator is still not a table); pictures inside groups and picture placeholders are taken from a deck, checked by their own bytes (magic bytes, 15 MB, pixel cap, decompression bomb; EMF/WMF/SVG skipped, no converter); a deck with pictures merged with Word/text files becomes a PDF so its pictures stay; a chapter shows up to one picture slide per two lesson slides (2 to 6). Flowcharts drawn with shapes and SmartArt are still not reproduced (change request).
- D-74: see [voice tutor](/flows/voice-tutor.md): the 503 sentence is shown, the tutor's load is its own, out of credits gives a plain message and the ops alert.
- D-46..D-51, D-60: one name rule set for universities, colleges, departments, programmes, subjects and chapters in the form and the API (create, and edit when the name changed); "hbfe6458475", "f7u5675878)(&", numbers-only and symbols-only names are refused on the field ([unique codes and names](/rules/unique-codes.md)). D-55/D-65: the user drawer shows Department only for HOD, Faculty and Student.
- D-73: a slide that cannot be drawn in its layout is drawn more simply (default design, plain list, title) with its narration, so Retry (= Regenerate of the same stored plan) no longer repeats the failure; a slide that cannot be drawn at all fails the job with its number and title and what to edit; chart and 3D slide text with "$" no longer breaks the slide; voice errors are no longer reported as drawing errors ([content review](/flows/content-review-loop.md)).
- D-45: dashboards (Super Admin, Super Admin college page, College Admin) open on the last 7 days; the College Admin dashboard gets the Date range picker; a picked range stays in the URL and wins ([analytics and reports](/flows/analytics-and-reports.md)). Analytics / Reports / Audit keep 30 days.
- D-41 is back in the release (owner, 2 Dec 2026, client bug D-68): topic markers and skippable, unscored [practice questions](/tables/edu-video-checkpoints.md) in chapter videos, Alembic **0067** (was the held 0064; head is now 0067). Bulk import (D-24) stays held. Videos made earlier show no topics until regenerated.
- D-56 hardening: every API answer to a signed-in request (access / refresh cookie or Authorization) or one that sets or clears a cookie carries `Cache-Control: private, no-store` and `Vary: Cookie` (downloads, captions and video keep their own `private, no-cache`, plus Vary: Cookie); the portal middleware sends its cookie-based redirects with the same two headers, so no proxy or CDN can hand one person's answer to another browser.

## 2026-12-01
- **Held back (owner, 1 Dec 2026): D-24 bulk import and D-41 topics / practice questions are NOT in this release.** Entries about them below describe code kept outside the repo; the student CSV import is unchanged. Alembic head is 0066 (0064 belongs to D-41). D-09: 0066 pads old series IDs. D-33: sign-in asks before it replaces another signed-in account.
- D-41: topic markers and skippable, unscored practice questions in chapter videos (Alembic **0064**); watch rules unchanged; videos made earlier show none until regenerated.
- Client bugs recheck (video): slide text and captions follow the measured sentence times of the narration audio (D-35, D-40; `SPEECH_TIMED_REVEAL`, no extra speech cost, existing videos need Regenerate); dense cards are wrapped, never cut; the captions button follows the player menu (D-37); the tutor's question box stays under an open conversation and a typed question goes to the conversation on screen (D-38).
- Client bugs recheck (users, sign-in): real teaching-load check, HOD post replaced only when confirmed, last active College Admin guard, e-mail edit, name / phone rules, per-request session owner (api/users, flows/sign-in).
- D-24: bulk import of colleges, departments, staff, academic structure and students from Excel/CSV (API); Students > Bulk import takes up to 5,000 rows in batches of 100. Department names are unique ignoring case, spacing, invisible characters and unicode form, also on rename.
- Client bugs recheck (institutions): university names are unique ignoring case, spacing, invisible characters and unicode form; Alembic **0061** keeps existing duplicates by adding their ID to the newer name (0058 is now a no-op, it would have failed on duplicates). College names are unique inside a university. The API checks state, district and PIN together for universities and colleges, on create and edit (D-03/D-04). Subject code on create and edit, one per programme (D-25). No ID is guessed in any form (D-08). Every audit row carries the college and the record's name; send for review / changes / regenerate / dismiss / role changes are audited; `/audit-logs` takes `college_id` (D-28). Student CSV reads Excel ANSI, UTF-16, semicolon and tab files and keeps spreadsheet line numbers (D-24) ([unique codes](/rules/unique-codes.md)).
- Client bugs recheck (ops): uptime counts from the window start (an outage at its start, or a total outage, is no longer dropped) and the monitor writes one check per clock minute (D-11); stored vendor error texts are cleaned on read, quiz errors never name the provider, Super Admins get a bell alert for provider account problems (D-13); `GET /notifications/deliveries` returns `status_counts` (every filter except status) for the status tabs (D-21); rendering `eta_seconds` is measured and counts down (D-23); Super Admin can link an old upload that has no college (D-27); Super Admin sees drafts of every college by design (D-34).

## 2026-11-28
- Client bug campaign closed for Phase 1 in-scope work. Status: `C:\Users\Arun K\Downloads\Quirri_B2B_Bugs_Status_28Nov2026.md` — **30 fixed**, **3 partial** (D-24 student CSV only / D-32 log-only mail / S-36 needs TTS word timestamps), **1 skipped** (D-29 plans). D-28 SA Audit trail at `/superadmin/audit`. Local Alembic **0060**; Quirri API on `:8001` in this environment.
- Wave 4 chrome/a11y (D-14/15/16/17/18/19/22/33/34): friendly field errors for duplicate college admins; table name truncate at ~1150px; denser/static sticky filters on short viewports; scrollable short sidebar; admin button + subject line-clamp; name trim + charset hint; branded 404s; empty-state icon alignment; multi-tab **last-login wins** with reload ([sign-in](/flows/sign-in.md)).

## 2026-11-27
- Wave 2 (D-06/07/08/09/25/26): HOD create requires department and stamps `department.hod_user_id` (pending OK); teaching load capped by programme duration + year/semester consistency; create ID fields show “Assigned on save”; new series IDs stay zero-padded to 4 (no historical remigrate); subject official code editable on PATCH; college detail can add/remove admins; Platform Users has Edit profile (name/phone/dept/load). Credits/elective/regulation held as CR ([unique codes](/rules/unique-codes.md)).
- D-27 / D-35 (Wave 1): college-scoped edu_video upload, send-to-hod and publish all require a programme→chapter link (`chapter_id`). Cascading Subject/Chapter QuirriSelects mark loading before paint so they enable when the semester has subjects/chapters ([content review](/flows/content-review-loop.md), [edu-video API](/api/edu-video.md)).

## 2026-11-03
- Frontend owner decisions (P4 DECF):
  - Orange contrast (decision 1) was rejected by the owner: the brand orange #F5821F stays exactly as design-system.md §2 specifies (white text on orange fills, orange words). e2e/journeys-a11y.spec.js ignores colour-contrast nodes whose pair is #F5821F only.
  - OTP (decision 24): OTPModal, `authApi.sendOtp` / `verifyOtp`, `otpSchema` / `otpField` removed from the frontend.
  - Forms run on zod 4 with @hookform/resolvers 5 (decision 28); `required_error` / `invalid_type_error` became `error`.
  - Reset password button reads "Save password" (decision 29).
  - Regenerate / edit of an approved quiz shows the staff document's `attempt_count` (decision 9).
  - Student classroom player loads `GET /edu_video/captions/{job_id}` as a captions `<track>` with an on/off toggle, hidden when the probe is not 200 WebVTT.
  - DECB wiring: taken university / college code is a 409 shown under the Code field (the "created as … already in use" toast is gone); publish 409 for an open change request and the `unpublished_job_ids` toast; daily-cap 429 sentences verbatim (tutor no longer says "Please wait a moment" for them, no retry); 413 detail shown; College Admin cannot act on College Admin rows (`canManageUser`); head-of-department pickers list HOD accounts only; seat meters use `seats_used`; OTP routes gone from api/auth.md; nothing reads `plan`.

## 2026-11-02
- Phase 2 remediation changed these product facts (full list; the concept files still need folding in):
  - Login lockout: 5 failures per account+address, 50 per account; a lockout looks like a wrong password (401), no 429.
  - Password change or reset ends all access tokens at once (users.token_version) and clears the cookies on change.
  - Common passwords are refused and a new password must differ from the old.
  - Reset and OTP mail: one per account per 120 seconds.
  - Reactivate answers 409 for an account that never activated; use Resend invite.
  - Year promotion moves the semester with the year; a second run in an academic year needs repeat_confirmed.
  - A college move clears department, programme, semester and subject assignments and rechecks the seat cap.
  - Students need a department on POST /users. Non-superadmin accounts need a college.
  - Reports and dashboard rows count active students only; completion follows the student's programme.
  - Faculty no longer read colleagues' email or other staff's subject lists.
  - Audit log: page, page_size, total; ranges today, last_7_days, last_30_days, last_90_days, all_time; unknown range 400 on audit, reports and dashboard.
  - Report dates and term boundaries use IST.
  - Failed one-time-link emails are not stored or retried.
  - /setup/superadmin exists only with ENABLE_BOOTSTRAP=true on a local ENVIRONMENT. Any other ENVIRONMENT value behaves as production.
  - Migrations 0047, 0048 are new; 0048 constraints are NOT VALID until validated per environment.
  - Tutor is student-only: staff get 403 on /voice_qna/conversation and /chat (docs/knowledge/api/voice-qna.md already says so; its 30 s timeout should read 40 s).
  - Voice API bearer tokens live 1 hour, not AUTH_TOKEN_TTL_DAYS; the login cookie takes precedence everywhere.
  - Voice limits are per user, not per IP. A voice call ends at VOICE_MAX_CALL_MINUTES (default 30); new call_ended reason: time_limit.
  - An archived chapter, subject, semester, programme or department hides its content from students everywhere (app/edu_video/visibility.py).
  - Video jobs: a slide that cannot be drawn after 3 tries fails the video. JOB_MAX_RUNTIME_SECONDS (default 3 h) stops a job. job.error_message holds a plain sentence; the raw detail is only in logs.
  - New API field: GET /edu_video/status/{id}.plan_quality; plan_json gains quality. PUT publish and send-to-hod can answer 409 on a race. Upload refuses a file whose content does not match its extension.
  - MCQ: POST generate answers 409 unless the video is DONE, 503 on a database fault. Report bands are 80 and 60. Long documents are sampled across their length. All three features read documents through app/voice_qna/services/parser.py.
  - /edu_video/themes, /designs and /avatars need a login. Slides use the DejaVu fonts shipped with matplotlib on every machine.
  - Voice tutor: the type-instead box and inline conversation rename now exist in the student panel (docs already described them). Not built from the docs: call_ended handling and per-chapter session filtering.
  - Bell desktop alerts: hidden tabs poll every 120 s when permission is granted; clicking a desktop alert opens its deep link.
  - Failed supporting lists: useAsyncResource { lookup } shows a toast; 401/403 stay silent.
  - Quiz drafts live in sessionStorage per chapter and are cleared on submit and sign-out.
  - Login: an unknown role is refused; it no longer falls through to student.
  - Plan state (pk_plan, plan, planSelected) is gone from the client session.
  - Deploy: migrations are a separate step after a pg_dump, not part of container start. A failed health check restores the previous image; the schema is not rolled back.
  - Deploy: API and frontend listen on 127.0.0.1 only; nginx on the same host is the only public path.
  - Interview worker and egress are gone from both compose files and the deploy.
  - Local LiveKit keys now come from .env through LIVEKIT_KEYS; docker/egress.yaml is deleted.
  - CI: ci.yml in both repos gates deploy. Daily backup workflow and 30-minute uptime workflow exist in the backend repo.
  - Muted text --neutral-500 is now #626D71 (AA on canvas); docs/agent/design-system.md section 2 still says #707A7E and needs updating. The frozen login keeps #707A7E through the guard block, so login hints stay at 4.39:1.
  - Card titles (Panel, data-viz cards) are h2 now; design-system.md section 4 can note :is(h2,h3).
  - Every portal shell has a Skip to content link and main#main-content; new shared pattern .skip-link.
  - ColumnChart / TrendChart take a label prop for their text alternative; Recharts lives in data-viz-charts.jsx and must not be imported directly.
  - VoiceQnaPanel must be loaded through next/dynamic; a static import fails bundleSplit.test.js.
  - API docs (/api/docs, /api/openapi.json) exist only when ENVIRONMENT is local; production and staging return 404.
  - Sign-in limits are per account (5/min login, 3/min forgot password and send code, 10/min verify code) with a 300/min per-address ceiling.
  - DATABASE_URL is required; there is no built-in default.
  - Audit log now covers chapter upload, delete, publish and quiz generate, approve, question edits, attempt reset.
  - Video download sends Cache-Control: private, no-cache. API JSON is gzip-compressed above 1 KB.
  - Migrations 0049+: case-insensitive unique indexes; emails are stored lower-case on write.
  - A deleted chapter leaves all reports, leaderboard and analytics numbers. Archived chapters leave completion only.
  - Archiving a department needs force when it has published chapters; a semester cannot be archived while active students are placed in it.
  - Unique-rule conflicts answer 409 everywhere.
  - HOD and Faculty pipeline mail opens /faculty/videos and tells them to ask the College Admin to regenerate a failed video.
  - qna_sessions.last_started_at marks each resumed run. Alembic head is 0050.
  - New settings: DB_POOL_SIZE, DB_MAX_OVERFLOW, DB_POOL_TIMEOUT_SECONDS, DB_POOL_RECYCLE_SECONDS (add to .env.example).
  - Voice tutor: the browser uses the login cookie only. No token is kept in localStorage, and any old voiceQnaToken is removed at sign-in and logout.
  - Lesson plan editor shows a warning note listing degraded chapters and slides (not planned, dropped, not fact-checked, missing illustrations, cut at the length limit).
  - Student leaderboard refreshes every 60 s (was 15 s) and on tab focus.
  - pk_role is re-synced from /auth/me where the profile hydrates: always in admin and faculty portals, only on a missing profile in student and superadmin.
- Full product working map for Claude Code: [How Quirri B2B works](/product.md) plus flows for [sign-in](/flows/sign-in.md), [college provisioning](/flows/college-provisioning.md), [student learning](/flows/student-learning.md), [voice tutor](/flows/voice-tutor.md), [notifications lifecycle](/flows/notifications-lifecycle.md), [department change](/flows/student-department-change.md), [analytics and reports](/flows/analytics-and-reports.md). Rules: [unique codes](/rules/unique-codes.md), [off features](/rules/off-features.md). All five role files now list live nav. Publish is HOD/Faculty only.
- Claude Code handoff refreshed: `CLAUDE.md`, `AGENTS.md`, `docs/agent/HANDOFF.md` § Current. Backend runbook (WSL hung / `wslrelay` / uvicorn without `--reload` / WSL Postgres 18 / alembic **0045**). Portal chrome skill for the Alerts bell on all four post-login shells. Windows Application Control blocks `graphify.exe` — use `py -m graphify`. `scripts/check-knowledge.mjs` is in the repo.
- Knowledge aligned to live APIs: bell = `/notifications/inbox*`; `/notifications/mine` is email history; new table [user_notifications](/tables/user-notifications.md). Faculty `/faculty/staff` and `/faculty/reports` are HOD-only (Faculty → portal 404). `/student/classroom` redirects to My subjects. Interview module remains off.

## 2026-10-31
- Faculty hitting `/faculty/staff` or `/faculty/reports` by URL now gets the portal 404 (same as an unknown path). HOD still uses those modules. Super Admin dashboard date range is one QuirriSelect (no duplicate in-flow copy). Collapsed sidebar mark uses `priority` to avoid LCP warning. `/student/classroom` redirects to My subjects.
- Alembic `0045_user_notifications` (was a second `0040`) creates `user_notifications`. Inbox `GET /notifications/inbox*` is live after API restart.
- Bell icon uses the in-app inbox APIs (`GET /notifications/inbox`, `GET /notifications/inbox/unread-count`, `POST …/read`, `POST …/read-all`). `/notifications/mine` stays email history. Rows open from `resource_type` + `resource_id` by role. Seven pipeline/assessment events only.
- HOD / Faculty dashboard, students Performance, and subjects request `GET /analytics/department?range=all_time` so “to date” KPIs match roster quiz scores (API default is last_30_days). Analytics page still has the range picker.
- Product notifications stay email-only: `whatsappOff.js` hides WhatsApp on Super Admin / College Admin deliveries and event chips; lists request `channel=email`. Student chapter/assessment filters use `QuirriSelect` (no OS `<select>`).
- Student dashboard `GET /edu_video/student/videos` 500 and HOD `GET /api/v1/faculty/overview` 500 were WSL Postgres lagging at alembic **0039** while the ORM expected **0044** (`generating_since`, `set_version`, watch-progress tracking columns). Migrated the API DB (`alembic upgrade head` in WSL). Windows Postgres at 0032 is a different instance — do not migrate that thinking it is the API. After migrate: student home loads lectures; HOD queue is “All caught up”; jobs list 200.
- In-app + desktop alerts for all 15 catalogue events, all four portals. Bell polls `GET /notifications/mine`; unread is last-seen in `localStorage`; desktop `Notification` only after in-UI grant. Inbox: SA/CA Your alerts tab, HOD/Faculty Messages, Student `/student/notifications`. Deep links in `src/lib/notifications/scenarios.js`.

## 2026-10-30
- MCQ editor aligned to backend master `check_question`: single/multiple always send options A–D (C/D required); true/false stays True/False only; question text min 3 characters.

## 2026-10-29
- MCQ / assessment: watch gate trusts server `percent` + `watch_complete` (heartbeats until complete; skip-ahead shows “keep watching”); 429 shows `detail` and disables submit/generate for `retry_after`; student GET 409 during regen is “being updated”; approve sends `set_version` and reloads on conflict; staff can edit/add/remove questions (live sets confirm `unapprove=true`) and reset a student’s attempt with a reason.
- Student Voice Q&A: type-instead composer (`POST /voice_qna/chat`) when the mic is blocked, the tutor is slow/fails, or the student prefers typing; conversation rename (`PATCH /voice_qna/conversations/{id}`). LiveKit start/join unchanged. `call_ended` reasons now include `service_error`, `startup_failed`, `invalid_session`.

## 2026-10-27
- Faculty dashboard after sign-in: teal welcome + next-steps (always shown), KPIs for subjects/students/lectures/completion, assigned-subject list, honest empty review/at-risk copy. One orange CTA.
- Full portal QA: student tutor history is chapter-scoped (`document_title` ↔ `source_filename`); silent calls drop from the list when idle; Faculty tab title no longer flashes "HOD / Faculty".
- Voice Q&A: LiveKit `call_ended` (`student_goodbye` / `idle_timeout`) is a normal hang-up — calm "Call ended" copy + Start new conversation. Agent crash still shows the error banner + Retry (`parseCallEndedReason`, `VoiceQnaPanel`).
- Backend remaining pack (`BACKEND_INTEGRATION_NOTES_26OCT2026_REMAINING.md`): applied on master. **No API contract change.** Voice agent now fails fast on a retired Sarvam TTS model / missing key (UI still 502 → "Voice assistant is unavailable"). Health no longer stalls during video renders (`PIPELINE_WORKERS`). New illustrations use `gpt-image-1.5`; existing videos need the existing regenerate action.
- Owner: product notifications are email only. Portals hide WhatsApp (channel filter, labels, inbox meta, health row). Delivery lists request `channel=email`. Helper: `src/lib/product/whatsappOff.js`.

## 2026-10-26
- Portal settings/account chrome: shared `AccountSettings`, `SettingsNotificationsTab`, `syncSessionUser` after PATCH `/auth/me`, `useAccountScope`, tab titles via `usePortalDocumentTitle`. Super Admin / College Admin / HOD Settings → Notifications links to the Notifications Rules tab; Faculty / Student keep personal `/notifications/rules` switches.
- Password catalog is 8–72 with upper, lower, and a digit (`PASSWORD_RULE_MESSAGE`). Phone is Indian 10-digit starting 6–9 (`toIndianMobile`).
- Settings sign-out calls POST `/auth/logout`. Super Admin recent sign-ins read GET `/audit-logs` (Signed in, last 30 days).
- Dev: `reactStrictMode: false` in `next.config.js` (owner) so effects are not doubled. Local-only and **stashed** (not in the product commit): `scripts/preview.mjs`, `scripts/warm-routes.mjs`, package `preview`/`warm`, `.playwright-mcp/` screenshots, `.cursor/skills/quirri-design/SKILL.md`. Restore with `git stash list` if needed. Canonical design law stays in `docs/agent/design-system.md`.

## 2026-10-22
- Backend integration notes: no API contract change; `INTERVIEWS_ENABLED=false` routes stay 404 (feature off). Notification prefs stay on `/notifications/rules`; inbox is `/notifications/mine`; there is no `/preferences` route. Frontend hides leftover interview fields (`src/lib/product/interviewOff.js`).

## 2026-10-20
- AI interview module switched off in the backend (`INTERVIEWS_ENABLED=False`): interview routers unmounted (api/livekit-interview, api/interview-assignments marked disabled); interview report type + column, interview notification events / e-mails, health row and analytics cohort no longer offered; interview scores no longer count in `avg_score` (api/reports, api/analytics, api/faculty, api/health, api/notifications). No tables or data changed.

## 2026-10-14 (QA round)
- Cancel invite (`POST /users/{id}/revoke-invite`) added to api/users.md and flows/account-activation.md; `/edu_video/jobs` items carry `tenant_id` + `college_name`.

## 2026-10-14
- QA fixes (backend): subject-limited Faculty content metrics narrowed to their subjects (rules/staff-scope, metrics completion / watch-time / average-score / pass-rate / qa-demand); Q&A demand label "Not linked to a subject" + off-topic turns excluded; department HOD rule + HOD picker filters (tables/departments, api/users); voice tutor history accepts the login cookie (api/voice-qna); `mcq_status` on the jobs list (api/edu-video); interview `score_range=0-50` (api/livekit-interview); reports label Quizzes (api/reports); new api/health.
- Bundle created (OKF v0.2): access rules, 5 roles, 8 flows, 15 tables, 13 API modules, 8 metrics - from the code as of migration 0037.
