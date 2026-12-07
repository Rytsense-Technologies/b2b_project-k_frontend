---
type: Postgres Table
title: "edu_video_timelines and edu_video_checkpoints"
description: "Topic markers and practice (pause-and-check) questions of a chapter video (migration 0069, D-41 / D-68)."
tags: [table, postgres]
status: stable
sources:
  - resource: "b2b_projectk/app/models/edu_video_checkpoint.py"
  - resource: "b2b_projectk/app/edu_video/checkpoints.py"
generated:
  by: claude-opus-5-5/okf-builder
  at: "2026-12-07T13:30:00+05:30"
---
# Schema
| Column | Meaning |
|---|---|
| timelines `job_id` | one row per video; none for a video made before 0069 |
| timelines `render_id` | the cut: derived from the job and its `video_file_name`, which is new for every finished render; a row of another cut is ignored on read |
| timelines `markers` | `[{title, start}]`, start in seconds measured on the narration; neighbouring slides with one title are one topic |
| checkpoints `job_id`, `render_id`, `marker_index` | where the lecture stops (start of that topic, 1 or later); one live question per place |
| checkpoints `question`, `options` (2-4), `correct_index`, `explanation` | the question, written by staff |
| checkpoints `version` | edits and deletes must send the version they saw (409 otherwise) |
| checkpoints `deleted_at` | soft delete |

# Notes
- Practice only: the server judges an answer and stores nothing. No score, report, progress, leaderboard or notification reads these tables.
- The scored quiz stays unseen: a question that is, or nearly is (70% of the words shared), a quiz question of the same chapter is refused (409), and hidden if the quiz gets it later. Word overlap does not catch a full rewording: staff must not paraphrase the quiz.
- Markers are optional: they are written in a savepoint, so a failure (or a database before 0069) never costs the rendered video.
- A new render leaves older checkpoints without a place (`hidden: video_changed`). Staff put them back by editing.
- At most 10 questions per video. Audit: "Added / Edited / Deleted a practice question".
- A marker never counts watching: students can open only topics they have reached. Watch rules are unchanged ([video_watch_progress](/tables/video-watch-progress.md)).

# Related
[edu-video API](/api/edu-video.md) · [student learning](/flows/student-learning.md) · [content review loop](/flows/content-review-loop.md)
