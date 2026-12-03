# Planning from a rough request

Apply when the user asks for a plan or explicitly invokes a planning skill. A rough prompt is enough to start; don't ask the user to rewrite it.

- Restate the likely goal and inspect relevant repo files and docs before asking questions the repo can answer. If a decision about target, scope, cost, security, or irreversible actions remains ambiguous, ask and wait. Otherwise, ask only when the answer would change the plan; label minor assumptions.
- Map the relevant paths and symbols, how they interact, and what must stay unchanged. Propose the smallest viable change and concrete verification steps. Separate confirmed facts and decisions from assumptions and open questions.
- Follow the invoked skill's workflow, including its spec and plan artifacts. Without a skill, present the plan inline unless the user asks to save it; follow the repo's plan location, or use `docs/` if none is defined.
- Planning is not permission to edit implementation files or execute the plan. Write planning artifacts only when requested or required by the explicitly invoked skill.
