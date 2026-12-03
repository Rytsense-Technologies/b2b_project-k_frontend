---
type: Flow
title: "Content review loop (upload to publish)"
description: "College Admin uploads and sends a chapter video; HOD / Faculty review, request changes (with a note) or publish; history is recorded."
tags: [flow, content, review, edu-video]
status: stable
sources:
  - resource: "b2b_projectk/app/edu_video/routes.py"
  - resource: "b2b_projectk/app/edu_video/review_log.py"
  - resource: "b2b_projectk/alembic/versions/0037_review_loop.py"
  - resource: "src/components/shared/EduVideoContentStudio.jsx"
  - resource: "src/app/faculty/(portal)/videos/page.jsx"
generated:
  by: claude-opus-5-5/okf-builder
  at: "2026-10-14T12:00:00+05:30"
---
# Steps
1. **Upload** - College Admin `POST /edu_video/upload` (PDF/DOCX/PPTX/TXT, department, **required** `chapter_id` for college-scoped uploads; SA unscoped ops uploads may omit it). Job goes PENDING -> EXTRACTING -> SCRIPTING -> AWAITING_REVIEW.
2. **Plan review** - CA edits the lesson plan (`PUT /jobs/{id}/plan`) and submits (`POST /jobs/{id}/submit`) -> RENDERING -> DONE.
3. **Link** (legacy) - `PATCH /jobs/{id}/chapter` places an older unlinked job under a [chapter](/tables/chapters.md); required before send/publish (D-27). An old Super Admin upload with no college joins the college and department of the chapter a Super Admin links it to; a published video must be unpublished before it is linked or moved.
4. **Send for review** - `POST /jobs/{id}/send-to-hod` (only when DONE **and** `chapter_id` set) sets `sent_to_hod_at`; history `sent_for_review`; email HOD + that subject's faculty.
5. **Reviewer decides** (HOD, or Faculty for their subjects - [staff scope](/rules/staff-scope.md)):
   - **Publish** `POST /jobs/{id}/publish` -> `published_at`; history `published`; students notified. Needs `chapter_id` (400 if missing, D-27). 409 while a change request is open (regenerate or dismiss first). Returns `unpublished_job_ids`: earlier published videos of the chapter it took offline (history `unpublished`); the reviewer's toast says so.
   - **Request changes** `POST /jobs/{id}/request-changes` `{plan, note}` -> saves edited plan, `changes_requested_at/by`, `change_note`; history `changes_requested`; email College Admin.
6. **College Admin acts** on a change request (Content › "HOD feedback"):
   - **Regenerate** `POST /jobs/{id}/regenerate` -> re-render from the edited plan, clears the request; when DONE it is back in the review queue (`sent_to_hod_at` kept).
   - **Dismiss** `POST /jobs/{id}/dismiss-changes` -> clears the request, chapter stays in review.
7. Anyone in scope can read `GET /jobs/{id}/history` and add `POST /jobs/{id}/comments`.

# States a reviewer sees
Awaiting review (`sent_to_hod_at`, not published) · Changes requested (`changes_requested_at`) · Published (`published_at`).

# Who sees an unpublished chapter (D-34, intended)
- **Super Admin**: every college's chapters from the moment of upload, drafts included (content oversight). The Library says so.
- **College Admin**: their college. **HOD**: their department. **Faculty**: their subjects. Nobody in another college (404).
- **Students**: nothing until it is published.

# Rules
- Job errors never name a provider or its billing (D-13): `GET /edu_video/jobs` and `/status/{id}` clean the stored text, old rows included. A provider account problem alerts ops (webhook) and puts a bell alert on every Super Admin.
- A RENDERING job carries `eta_seconds` (measured pace; null once overdue) and `eta_hint` (D-23).
- Retry on a failed chapter = Regenerate: it re-renders the **stored plan unchanged** (no new planning). A slide whose layout cannot be drawn is drawn more simply instead of failing the video (chosen design -> default design -> its words as a plain list -> its title), with its real narration. Only a slide that cannot be drawn at all fails the job, with "Slide N ("title") could not be drawn ... Open Edit slides, shorten or simplify the text of that slide, then Save & regenerate." A voice failure is reported as a narration failure, never as a drawing one (D-73).
- Slide edits are rejected after publishing (`400 Already published`); the UI hides "Edit slides" on published chapters.
- Read-only Faculty get 403; out-of-department gets 404.
- **Publish is HOD / Faculty in scope only** (CA / SA 403 since 26 Oct 2026). Needs sent-to-HOD, a finished video (`DONE` + `output_path`, else 409), and a programme→chapter link (`chapter_id`).

- HOD / Faculty reviewers can add [practice questions](/tables/edu-video-checkpoints.md) to a video that was sent for review (Videos > Published > Practice questions). Never quiz questions; not scored (D-41).

# Related
[edu_video_jobs](/tables/edu-video-jobs.md) · [edu_video_review_events](/tables/edu-video-review-events.md) · [MCQ approval](/flows/mcq-approval.md) · [edu-video API](/api/edu-video.md)
