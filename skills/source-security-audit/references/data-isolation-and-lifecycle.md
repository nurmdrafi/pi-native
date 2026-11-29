# Data isolation and lifecycle

Read this when the authorized source review touches tenant-owned records, derived copies, backup or restore, or a deletion or revocation promise.

- Identify the protected record, authorized principal, and the rule governing each read or write. An owner field is not enforcement by itself: find the query predicate, namespace, or policy that binds the operation to the authenticated owner. Include jobs, imports, and bulk operations where applicable.
- Follow the record into caches, search, exports, backups, and logs. Check both who can read each copy and how permission or retention changes reach it. For an export, check authorization when selecting records and when serving the finished artifact.
- For deletion or revocation, inspect whether queued work can reintroduce stale state and whether restore reapplies current access and retention rules. Distinguish a documented lifecycle guarantee from a preference.
- Where an external policy or runtime fact is decisive, mark that boundary unverified. Name the exact policy, invalidation rule, or retention setting the owner can inspect. Do not probe the service.
