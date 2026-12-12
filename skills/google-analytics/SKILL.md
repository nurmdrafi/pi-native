---
name: google-analytics
description: Use when managing GA4 configuration or querying reports with Google Analytics Admin and Data APIs from Node.js. Not for browser tracking installation or non-Node.js projects.
disable-model-invocation: true
---

# Google Analytics for Node.js

Use this skill for Node.js server-side Google Analytics API work, not frontend tracking installation. Inspect the project and reuse its package manager, authentication, and existing client before proposing dependencies.

- **Admin API:** Manage accounts, properties, streams, custom dimensions, key events, and integrations. Read [the Admin Node.js reference](references/admin-nodejs.md).
- **Data API:** Query GA4 reporting dimensions and metrics, or check their compatibility. Read [the Data Node.js reference](references/data-nodejs.md).

The local references include the upstream Admin use cases, Data schema examples, setup, and Node.js workflows; they can be read offline. Live API calls require network access, and this snapshot is not the complete or necessarily current Google API documentation. Use Application Default Credentials (ADC) or the project's existing supported authentication. The identity needs access to the Analytics property; read-only calls use `https://www.googleapis.com/auth/analytics.readonly`, while configuration changes require appropriate edit permissions and scopes. Never inspect credential files or run interactive login without permission. API enablement, dependency installation, and remote configuration changes require user approval. If needed, the Cloud service names are `analyticsadmin.googleapis.com` and `analyticsdata.googleapis.com`.

Choose the API version supported by the required operation; upstream recommends v1beta for normal use and v1alpha for Admin features not available there. Check current official documentation before relying on version-specific capabilities. Avoid real identifiers or sensitive analytics data in examples and logs.

Adapted from Google's [Analytics skills](https://github.com/google/skills/tree/28e9c53a55d63aba90db1b675ed06f24278a6455/skills/analytics), licensed under [Apache 2.0](assets/LICENSE). Changes: combined Admin and Data guidance, retained Node.js only, and adapted setup and safety instructions.
