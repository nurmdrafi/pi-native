# Modern Web Guidance

[Chrome's Modern Web Guidance](https://developer.chrome.com/docs/modern-web-guidance) is a design-time reference, not an app dependency or a browser test. Use it when choosing a platform feature or deciding whether an existing workaround still earns its keep.

1. Read the project's supported browsers and closest UI primitives first. If the support floor is unclear and the feature is essential, keep the existing compatible path until the target is confirmed.
2. Look up the behavior, not a presumed implementation (for example, “keep focus inside a modal and restore it on close”). If the approved CLI is already available, use `DISABLE_TELEMETRY=1 modern-web-guidance search '<generic platform question>'`, then `DISABLE_TELEMETRY=1 modern-web-guidance retrieve '<guide-id>'` for the best match. Otherwise use the public Chrome docs, [Baseline](https://web.dev/baseline), and MDN compatibility tables. Do not include private URLs, paths, or user data in a query.
3. Keep an established project primitive if it already solves the problem. For a new choice, compare support with the project's actual target matrix, not just the Chrome version on this machine. A supported native feature can replace a workaround; an additive enhancement can be skipped where unsupported. For essential behavior, keep a tested fallback or choose a supported primitive. Do not opt into Origin Trials or volatile features by default.
4. Verify the user-visible contract: keyboard and focus for interactive controls, overflow at narrow widths, and the fallback in a supported engine that needs it. A Chrome-only pass does not establish cross-browser support. Record feature, fallback, and engines actually checked.

## Optional setup by host

These are the [upstream installation commands](https://github.com/GoogleChrome/modern-web-guidance#readme). Review the package and confirm the host and scope before running them; no plugin is necessary to follow this workflow. Upstream documents Node.js 22+ for the CLI. Set `DISABLE_TELEMETRY=1` in the launch environment if you want to opt out of upstream telemetry without changing shell startup files.

| Host | Upstream installer |
| --- | --- |
| Pi | `pi install git:github.com/GoogleChrome/modern-web-guidance` |
| Codex CLI | `codex plugin marketplace add GoogleChrome/modern-web-guidance`, then `codex plugin add modern-web-guidance@googlechrome` |
| Antigravity CLI | `agy plugin install https://github.com/GoogleChrome/modern-web-guidance` |

Reload or start a fresh session in the chosen host, confirm the skill is discoverable, and check one generic feature query. Do not claim the plugin works until those checks run.
