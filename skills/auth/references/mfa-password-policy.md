# Login MFA and password policy

Use the existing auth stack. Treat login as ordered states: credentials → optional MFA → password expiry check → authenticated session. Keep login MFA separate from registration and password-reset OTP. Changing a password returns the user to login; it does not establish a session.

## Session boundary

- Classify each response by endpoint, status, and body. Only a completed IdP response with a valid `access_token` enters session setup, profile load, and redirect. Reject incomplete or contradictory success bodies without creating a session.
- Bind the profile and permissions to the bearer that fetched them. Accept a replacement only from a proven refresh of that session; a shared-storage write is not proof. Discard stale results after logout or session replacement. On a cross-tab account change, stop protected requests and reset or reload user-scoped state before using the new bearer. Use a stable account/session identity to distinguish an account change from ordinary rotation.
- Distinguish a transient profile-load failure after MFA from a rejected bearer. Keep protected content gated; where the IdP permits it, retry profile setup for the verified result instead of reusing a consumed code or asking for a new one.
- In NextAuth v4, handle challenges on a separate pre-auth path. Have `authorize()` return a user only after consuming a short-lived, single-use completion record issued by the server and bound to the originating browser. The record must reflect a successful IdP response, not a bearer supplied by the browser. Do not carry challenge state in NextAuth error strings. Apply the same boundary in other stacks without migrating frameworks or routers.

## Challenge state

Keep MFA and password-change tokens in transient memory or short-lived server-side state only. Never put them in URLs, logs, analytics, persistent browser storage, session payloads, or Authorization headers. Clear them on cancellation, restart, completion, or transition to another challenge. Do not retain the original password across steps.
On an authenticated IdP `403` with `data.password_expired === true` (especially refresh), use the existing single-flight session teardown and return to login. Gate teardown on the bearer actually sent and the session the response belongs to. Keep it separate from pre-auth login and verification; neither a bearer-less `401`, a stale response for a replaced session, nor an ordinary `403` ends the current session.

## UBL API contract

Verify endpoints, fields, and limits for other IdPs rather than assuming this contract. For UBL, send `Accept: application/json` against the configured API base URL.

| Endpoint | Request | Response and next step |
|---|---|---|
| `POST /login` | `email` (employee ID also accepted), `password` | `200` with `access_token`: continue normal login. `200` with `data.mfa_required === true` and UI challenge data: show code screen. `403` with `data.password_expired === true`: use expiry branch. Other `403`: show message (e.g. missing delivery contact). `401`: invalid credentials. `423`: show lock message even if credentials were correct; no countdown without remaining time. `429`: ask user to wait. `503`: show delivery failure and allow retry. |
| `POST /app_login` | `employe_id`, `password`, `latitude`, `longitude`, `accuracy` | Same branches as dashboard login. Do not send location fields during verification. |
| `POST /mfa/verify` | `mfa_token`, `code` | `200` with `access_token`: continue normal login. `403` with expiry flag: use expiry branch. `401` with exact message `Wrong code.`: clear input and stay; other `401`: restart login with the message. `422`: handle invalid input; `429`: pause verify and resend for one minute. Prefer a stable backend error code when available. |
| `POST /mfa/resend` | `mfa_token` | `200`: keep the challenge token, clear the input, and tell the user to use the latest code. `401`: restart login. `429` or `503`: show feedback and start another 60-second cooldown. |
| `POST /password/expired` | `password_token`, `password` | `200`: confirm change and return to login. `401`: token expired or used; restart login. `422`: show password refusal and allow retry with the same token. Map validation `errors` to fields when present; the missing-field status is undocumented. `429`: ask user to wait. |

### MFA screen

Show the masked `data.sent_to` with `data.channel` and retain `data.mfa_token` only for this challenge. Keep the six-digit code as a string (leading zeros), enable one-time-code autofill, and prevent overlapping verify/resend submissions. A code is single-use and valid for five minutes. Resend invalidates the old code and starts a new five-minute window without resetting the five-wrong-attempt budget. Verify and resend share a 20-request/minute per-IP limit; a proxy can concentrate that traffic.

Disable resend for 60 seconds after the initial send. Restarting that cooldown after a successful resend is a conservative client choice, not a confirmed server contract. A verify `429` pauses both actions because the limit is shared; a resend-only cooldown does not block entry of a valid code. These controls are feedback, not a substitute for server rate limits.

Keep Back/Cancel available while verify or resend is pending. Abort on exit when supported and ignore late results so a discarded challenge cannot establish a session or change screens. Give the input a programmatic label and associate errors with it; a placeholder is not a label.

### Expired-password screen

Use `data.password_token` from login or verify, not the user's role, to decide whether to offer self-service. Without it, show the contact-manager path. The token is single-use and valid for ten minutes. Compare the confirmation field locally; do not submit it. Refresh carries no `password_token`; clear the session and start at login, not the password-change screen.

### Password forms

- Fetch public `GET /password-rules?role=<role>` using the current user's role for `/change-password` and the selected role for `/create-user` or `/update-user/{id}`. Refresh on role change and ignore stale responses. The expiry reply does not document a role; ask for backend support rather than guessing the role or its rules.
- `data: null` means policy off (baseline six-character minimum). Show minimum length and enabled requirements. Show history only when `history_count > 0`; personal-information, common-password, and password-history checks are server-authoritative, not client submit gates.
- Show the full password refusal `message` under the password field on `422`. Keep ordinary `403` field validation on create/update. Apply rules when setting a password, not when entering an existing one. Mobile password inputs must accept symbols and at least 64 characters; numeric-only input is for the MFA code.

### Dashboard admin settings

Hide navigation from non-Admins and enforce server-side authorization. Both endpoints require an Admin bearer and have rows for `all`, `DFF`, `TM`, `AM`, `RM`, `Admin`, and `PD`.

- `GET /mfa-settings`; `POST /mfa-settings` saves one `{ role, channel }` row. `all` supports `on`/`off`; roles support `off`/`sms`/`email`. MFA runs only when `all` is on and the role has a delivery channel. Warn and request confirmation before enabling a setting that would block users missing the required phone or email.
- `GET /password-policy`; `POST /password-policy` sends `role` plus changed fields only. On `all`, only `enabled`, `lockout_attempts` (0–100; 0 disables), and `lockout_minutes` (1–1440) apply. Role fields: `enabled`, `min_length` (6–64), `require_upper`, `require_lower`, `require_number`, `require_symbol`, `no_personal_info`, `no_common`, `history_count` (0–24), and `expiry_days` (0–3650); zero disables history or expiry. Role policy needs both switches on; warn when a role is enabled but `all` is off. Lockout needs only `all` enabled. Show `422` field errors. Expiry starts only for passwords set while the role policy is active.

## Verification and rollout

Test with mocked responses first: feature-off login, correct and incorrect codes, restart on expired/exhausted challenges, leading zeros, masked destination, resend cooldown, shared `429` cooldown, `503`, missing contact, and `423` distinct from bad credentials. At the screen and session boundaries, test accessible errors, cancellation followed by a late success, cross-tab account changes, and ordinary refresh. Verify expiry with MFA off and on, without a self-service token, on refresh, and with stale or used tokens. Assert no session is created on intermediate states or after password change. Test that authenticated expiry for the current session triggers teardown once, while pre-auth and stale responses do not. Cover `403` vs `422` on user forms, long mobile passwords, Admin gating, changed-field saves, and global/role switch interaction.

Ship compatible clients before activation. Coordinate staging verification and staged role enablement with the backend team; confirm actual delivery, old-code invalidation, the per-challenge attempt budget, and the shared IP rate limit on staging, not from mocks. Confirm minimum supported app versions before enabling either feature. Test expiry with a password set after policy activation.
