# Server-side map API proxy header contract

When an upstream rejects a Next.js proxy for missing headers, inspect the actual backend contract and the direct callers. Compare the approved backend example with the existing outbound request (method, target, Accept, Content-Type, credentials, Origin, Referer, query and body). Browser request headers are not automatically propagated to server-to-server fetches.

- Set Accept to application/json when the API requires JSON. Set Content-Type to application/json only when sending a JSON body or the backend explicitly requires it.
- If the upstream explicitly requires an Origin/Referer pair for an authorized project, use its configured trusted public origin and approved referer URL. Origin is scheme + host + port, without a path; a referer is a URL and may include the root slash. Do not unconditionally invent these headers, hardcode a different project's domain, or forward an untrusted caller's values. They are not a substitute for authentication.
- Do not turn a single route fix into a broad middleware rewrite. Inventory sibling proxy routes that share the same upstream policy, exclude unrelated endpoints and preserve their method, body, error mapping and existing defensive checks. A shared request helper is appropriate only if the contract really is shared.
- Keep service credentials server-side, use an allowlisted upstream, and never forward arbitrary incoming headers or secrets. Do not perform live production requests just to validate a change.

Test with intercepted/mock outbound fetch: expected headers on GET and JSON POST, origin/referer configured only for required upstreams, missing configuration fails as designed, unrelated routes unchanged, untrusted inbound Origin/Referer cannot override the trusted configuration, downstream user session is not signed out for service-auth rejection. Check the real source diff and report the contract that was verified.
