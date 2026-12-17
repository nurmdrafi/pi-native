---
name: typescript
description: Designs and reviews TypeScript types and APIs. Use for TypeScript refactors, JavaScript-to-TypeScript migrations, type narrowing, generics and inference, strict compiler settings, or declaration and module-resolution issues. Not for plain JavaScript, framework-specific design, or runtime-only debugging.
disable-model-invocation: true
---

# TypeScript

## Start with the consumer

- Inspect the relevant package's effective `tsconfig.json`, runtime and module format, and one representative call site. Follow local naming, formatting, and lint conventions. Reproduce with the package's existing typecheck, not a one-file compiler command.
- Identify what callers may pass, what they get back, and whether a change would widen, narrow, or break an exported contract. Infer local types; annotate public returns when inference would expose internals or unintentionally change the API.

## Model the contract

- Prefer inference or a concrete type over `any`. Accept `unknown` at external data boundaries and validate it before use, including server-side checks for data already validated by a browser. Reuse the project's schema or validation layer. An assertion, non-null operator, or `satisfies` check is not runtime validation.
- Represent mutually exclusive states as a discriminated union rather than optional fields that permit invalid combinations. Use exhaustive handling when a new variant must force consumer updates. Model expected failures as result variants when callers need to handle them; preserve the project's conventions for unexpected failures.
- Accept `readonly` collections when the function does not mutate them. Use `satisfies` to check a fresh literal against a contract without replacing its inferred type; use `as const` only when literal and readonly inference is intended.
- Keep a type parameter when it expresses a relationship: `get<T, K extends keyof T>(object: T, key: K): T[K]` ties the return type to the selected key. Prefer a concrete type or union when inputs are independent. Introduce mapped or conditional types only when they capture a real relationship more clearly than explicit types.

```ts
type Port = { ok: true; value: number } | { ok: false; reason: "invalid-port" };

function parsePort(input: unknown): Port {
  if (typeof input === "number" && Number.isInteger(input) && input >= 1 && input <= 65535) {
    return { ok: true, value: input };
  }
  return { ok: false, reason: "invalid-port" };
}
```

The caller can access `value` only after checking `ok`; callers passing untrusted input still get runtime validation.

## Keep functions easy to use and test

- Use names that reveal intent and units: `timeoutMs`, `isArchived`, `hasAccess`. Use literal unions for closed sets such as status or mode; keep unconstrained user input as `string` until validated.
- Replace ambiguous positional arguments with a named options object when the call site is hard to read. If a boolean selects a different operation, expose separate functions (for example, `archiveUser` and `deleteUser`); keep a flag when it simply toggles one option of the same operation.
- Prefer guard clauses for invalid input and early exits. Keep domain calculations independent of I/O when that makes them easier to test; put fetches, writes, and logging at the boundary. Follow repository conventions rather than imposing line or argument limits.
- Prefer the promise API for one-shot async work when both forms exist; callbacks still fit events and subscriptions. Throw or reject with an `Error`, not a string. Catch errors where the caller can recover, add useful context, or translate them into the project's error contract. Do not swallow rejections or wrap every call in a catch that just rethrows.

## Verify behavior and types

- Match resolution to the consumer. For modern Node.js running emitted files directly, inspect `module: NodeNext`, the package `type`, and relative ESM import extensions. For apps whose bundler owns emit and resolution, consider `moduleResolution: bundler` with `noEmit`. Do not assume a bundler-only import will work for consumers running Node.js directly.
- Keep `strict` enabled for new code where supported. Treat `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes` as separate migrations: the first makes undeclared indexed reads potentially `undefined`; the second distinguishes an omitted optional property from an explicit `undefined` unless the type allows it. Fix the affected contracts rather than hiding errors with assertions.
- Run the affected package's existing typecheck and relevant runtime tests. Cover normal, invalid, and boundary inputs plus rejection or recovery behavior when it changes. For a public type change, cover an accepted and a rejected call with existing type-test conventions; an unused `@ts-expect-error` should fail the typecheck if the rejected call becomes valid. When package entry points or public types change, check the declaration build and a representative consumer import.

## Local references and assets

Open only the relevant guide; repository conventions take precedence.

- For failing checks or changes to shared types: [diagnostic triage and staged migrations](references/patterns/diagnostic-triage.md).
- Types: [advanced types](references/type-system/advanced-types.md), [type guards](references/type-system/type-guards.md), [utility types](references/type-system/utility-types.md).
- Patterns: [error handling](references/patterns/error-handling.md), [async](references/patterns/async-patterns.md), [functional](references/patterns/functional-patterns.md), [modules](references/patterns/module-patterns.md).
- Design and review: [API design](references/architecture/api-design.md), [project structure](references/architecture/project-structure.md), [common mistakes and code readability](references/anti-patterns/common-mistakes.md). For browser-facing work, use the Browser and Delivery section of the project structure guide; skip it for backend and type-only tasks.
- Starters: [module template](assets/templates/module-template.ts.md), [service template](assets/templates/service-template.ts.md), [baseline NodeNext config](assets/tsconfig-presets/recommended.json), [stricter NodeNext config](assets/tsconfig-presets/strict.json). Compare presets to the effective config rather than replacing it wholesale; they assume `src/` input and `dist/` emit, and exclude tests from the project.