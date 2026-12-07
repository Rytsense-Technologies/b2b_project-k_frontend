---
type: API Module
title: "Users API (/api/v1/users)"
description: "Admin user management (Super Admin, College Admin)."
tags: [api, fastapi]
status: stable
sources:
  - resource: "b2b_projectk/app/api/v1/users.py"
generated:
  by: claude-opus-5-5/okf-builder
  at: "2026-10-14T12:00:00+05:30"
---
# Endpoints
| Method | Path | Who | Does |
|---|---|---|---|
| `GET` | `/users` | SA, CA | filters q, role (one or comma-separated, e.g. `hod,faculty`), department_id, program_id, semester_id, year_of_study, status, tenant_id (SA), include_counts (adds counts_by_role / counts_by_status, ignoring role and status filters); items carry `last_login_at` |
| `GET` | `/users/{id}` | SA, CA | incl. `last_login_at` |
| `POST` | `/users` | SA, CA | create pending + invite; CA only faculty/hod/student |
| `PATCH` | `/users/{id}` | SA, CA | incl. program_id / semester_id |
| `PATCH` | `/users/{id}/role` | SA, CA |  |
| `POST` | `/users/{id}/deactivate · /reactivate` | SA, CA | soft delete. Only SA may act on a College Admin (self included): CA gets 403, and the UI hides these actions on College Admin rows. Reactivating a student in a full college is 409. |
| `POST` | `/users/{id}/resend-invite` | SA, CA |  |
| `POST` | `/users/{id}/revoke-invite` | SA, CA | cancel a never-accepted invite: deletes the pending account + its links (409 if they ever activated). CA on a College Admin: 403 |
| `POST` | `/users/bulk-promote-year` | SA, CA | SA must send `tenant_id` (422 without); the UI runs it from the College Admin portal only |
| `POST` | `/users/bulk-import` | SA, CA | [bulk import](/flows/bulk-student-import.md) |

# Notes
[tenant scope](/rules/tenant-scope.md) applies. Changing a user's department / role, or deactivating them, clears them as HOD of departments they no longer qualify for ([departments](/tables/departments.md)). Changing a **student** department also wipes previous-department watch, quizzes, and tutor chats ([department change](/flows/student-department-change.md)).

## Rules (Dec 2026)

- **Teaching load (D-06):** years / semesters must exist in the department's active programmes and every semester must lie in an assigned year; a PATCH is checked merged with what is stored.
- **Head of department (D-07):** an HOD needs a department. If it already has a head: 409 unless `replace_hod: true` (create, PATCH, role). Editing anything else never moves the post.
- **E-mail (D-26, merged API 2 Dec 2026):** any admin who may edit the user may send `email` on `PATCH /users/{id}`. Never activated: changed at once, the old invite dies and a new one goes to the new address. Activated: **nothing changes yet**; the answer carries `pending_email` (`email` stays the old one) and a 6-digit code (24 h, 5 tries) goes to the new address; the owner confirms in Settings ([sign-in](/flows/sign-in.md)). Deactivated: 409 "Reactivate this account before changing its email." No route withdraws a request (a new one replaces it; deactivating ends it). The Super Admin Edit profile shows the refusals on the e-mail field and, for the visit, "Change requested: waiting for … to confirm" in the drawer; College Admin portals have no profile-edit form.
- **Phone errors:** a refused phone on `PATCH /users/{id}` or `PATCH /auth/me` is a 422 with one sentence ("Enter a 10-digit Indian mobile number…"); the forms show it under the phone field (`applyApiFieldErrors`).
- **Last College Admin (D-26):** deactivate, role change, college move and remove refuse (409) the last *active* admin; a pending invite is not a replacement. Emergency: `?confirm_last_admin=true` on deactivate, `confirm_last_admin` in the role / PATCH body.
- **Names and phones (D-19, D-31):** person names are letters, spaces and . ' - and are capitalised; phones are stored `+91XXXXXXXXXX` from +91 / 91 / 0 / 0091 input. Self-service names are capitalised but not letter-checked by the API.

