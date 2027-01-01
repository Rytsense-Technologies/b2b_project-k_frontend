---
type: Flow
title: "Sign-in, session, and portal routing"
description: "One login API, frozen login cards, role home, cookies, lockout, sign-out."
tags: [flow, auth]
status: stable
sources:
  - resource: "b2b_projectk/app/api/v1/auth.py"
  - resource: "src/middleware.js"
  - resource: "src/app/auth/login/page.js"
generated:
  by: cursor-agent
  at: "2026-11-02"
---
# Steps
1. Person opens `/auth/login` (or `/admin/login`, `/faculty/login`, `/student/login` — same frozen centered card, they redirect here).
2. `POST /auth/login` with email + password. Success sets **httpOnly** access (30 min) and refresh (30 days) cookies. Failure increments `failed_login_count`; lockout uses `locked_until`. Only the server counts and limits wrong tries: the browser keeps no lockout of its own, the form always stays usable and shows the server's answer (FE-12). About **5 attempts/min** platform-wide for this route — wait ~15s between Playwright portal logins.
3. `GET /auth/me` hydrates the session (`user` plus tenant/university/programme/semester names). Middleware (`src/middleware.js`) sends the role home:
   - `superadmin` → `/superadmin/dashboard`
   - `college_admin` → `/admin/dashboard`
   - `hod` / `faculty` → `/faculty/dashboard` (HOD vs Faculty menu comes from `GET /faculty/me`, not the cookie role alone)
   - `student` → `/student/home`
4. Unsigned or wrong-portal paths bounce back to login. Super Admin cannot use `/admin/*`; a student cannot use `/faculty/*`.
5. Sign-out: `POST /auth/logout`, then clear local session. Settings → Security “sign out of this device” is the same call.
6. Forgot password: `POST /auth/forgot-password` emails a reset link (`password_reset`). Change password while signed in: `POST /auth/change-password` (8–72, upper + lower + digit) and other sessions drop.

# Notes
Login **visuals are frozen**. Auth logic may change. New accounts never log in until [activation](/flows/account-activation.md). Profile edits: `PATCH /auth/me` (Indian mobile 10 digits starting 6–9). Super Admin Security can list recent sign-ins from `GET /audit-logs`.

## Multi-tab session (D-33)

**Last sign-in wins.** The cookies are shared by every tab. A sign-in / sign-out publishes `pk_auth_epoch` (`localStorage` + `BroadcastChannel`); other tabs drop their stored profile, reload and say why. Tab ids live in memory, so duplicated tabs also hear it, and a tab that slept checks when it becomes visible. Every request carries `X-Quirri-User` (the account the page was opened for); `get_current_user` (async and sync) answers **409** when the cookie belongs to someone else (`app/services/session_owner.py`), so a late click never writes as another account. No header = no check. Code: `src/lib/auth/sessionSync.js`, `SessionSync`.

**E-mail change (D-26, merged API 2 Dec 2026).** An admin's change of an *activated* account is only a request ([users API](/api/users.md)). Settings (every portal) reads `GET /auth/me/email` → `{ email, pending_email, expires_at }`; while `pending_email` is set the Profile card shows "Confirm new email". The owner types the new address, the 6-digit code mailed to it and their current password: `POST /auth/me/email/confirm { email, code, current_password }`. Wrong password / code show on their fields (400), a taken address on the e-mail field (409). Success ends every session and outstanding link of the account, this one included: the page says "Email changed. Sign in again with your new email." and opens login. The old address is told about the request and the change.

# Related
[Auth API](/api/auth.md) · [users](/tables/users.md)
