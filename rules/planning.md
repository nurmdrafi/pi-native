# When asked for a plan

- A rough request is enough to start. Inspect the relevant contract and callers before asking questions the repository can answer. Ask only for unresolved decisions that change scope, safety, cost or the proposed plan.
- Map the affected paths and contracts. Prefer existing behavior, deletion or reuse over new code. Do not add abstractions or features for hypothetical requirements. State the smallest viable change, what must stay unchanged, and concrete verification steps. Separate facts, decisions and open questions.
- Follow the explicitly invoked workflow. Otherwise return the plan inline unless the user requests a file. Stop before implementation.
