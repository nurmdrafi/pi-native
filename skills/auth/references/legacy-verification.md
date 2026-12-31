# Legacy bearer sessions and verification routes

Inspect the existing login, session storage, auth restoration, route guards, HTTP client/interceptor and verification endpoint contracts together before changing them. Do not migrate to NextAuth or change token storage for an isolated bug.

| Situation | Required response |
| --- | --- |
| Authenticated, unverified user; current session rejected by the app IdP | Use the existing central logout/refresh policy; if refresh is unavailable or fails, clear the active session and redirect once. |
| Logged-out user opening a valid email verification link | Allow the existing semi-public verification route if its contract permits it. Link token is not an authenticated session. |
| Invalid/expired email link, valid user session | Show the link error and valid resend/recovery action; do not log the user out just because a challenge token failed. |
| Signed-out page mount with no bearer | Skip authenticated validation; expected anonymous/credential failures should not be logged as application exceptions. |
| Upstream/service 401, transient network or 5xx | Follow the existing service error/retry policy; do not clear the app session or silence unexpected errors. |

- Identify which token failed by its endpoint and verified response semantics. If both kinds produce 401 and the backend contract is ambiguous, confirm before treating one as the other.
- Use the shared session helper and compare the failed token to the currently active token when async requests can overlap; a late response from an old session must not log out a newer login. Deduplicate simultaneous logout/refresh calls.
- On a wait-for-email screen, expiry can occur without navigation. If the verified product requirement includes detecting expiry on return, revalidate the current authenticated session on focused/visible transition with deduplication and cleanup; avoid periodic polling by default. Do not flash an initial loading state for silent revalidation.
- Preserve the intended anonymous deep link and return destination, and keep 401 login feedback visible. Suppress expected error telemetry only at the precise classified boundary, not every 401 or exception.

Regression cases: valid/invalid app bearer while waiting, anonymous valid and expired verification links, authenticated expired link without logout, retry/resend, focus revalidation without duplicate requests, late stale response, unrelated upstream 401 and network failure. Test the existing guard and API contract as well as the page. Verify installed dependencies match the branch before interpreting test/type errors.
