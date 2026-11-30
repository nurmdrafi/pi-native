/** Inert plan decoder and state reducer. No command, tool, or execution hooks. */
export type PlanStep = Readonly<{
  id: string;
  objective: string;
  dependsOn: readonly string[];
  files: readonly string[];
  verify: readonly string[];
}>;
export type Plan = Readonly<{ version: 1; goal: string; steps: readonly PlanStep[] }>;
type StepState = "pending" | "running" | "verified" | "blocked";
type RunState = "active" | "verified" | "blocked" | "stopped";
const MAX_BYTES = 128 * 1024;
const MAX_STEPS = 128;
const MAX_ITEMS = 128;
const ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;

function object(value: unknown, keys: readonly string[]): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Expected an object");
  const v = value as Record<string, unknown>;
  if (Object.keys(v).length !== keys.length || keys.some((key) => !Object.hasOwn(v, key))) throw new Error("Unexpected or missing fields");
  return v;
}
function text(value: unknown): string {
  if (typeof value !== "string" || !value.trim() || value.length > 4096) throw new Error("Invalid text");
  return value;
}
function list(value: unknown): string[] {
  if (!Array.isArray(value) || value.length > MAX_ITEMS || value.some((item) => typeof item !== "string")) throw new Error("Invalid list");
  if (new Set(value).size !== value.length) throw new Error("Duplicate list entry");
  return value.slice();
}
function id(value: unknown): string {
  if (typeof value !== "string" || !ID.test(value)) throw new Error("Invalid identifier");
  return value;
}
function safeFile(path: string): boolean {
  return path.length <= 4096 && path.split("/").every((part) => /^[A-Za-z0-9_-][A-Za-z0-9_.-]*$/.test(part));
}

export function parsePlan(markdown: string, checkIds: ReadonlySet<string>): Plan {
  if (Buffer.byteLength(markdown) > MAX_BYTES) throw new Error("Plan too large");
  const matches = [...markdown.matchAll(/^```autopilot-plan[ \t]*\r?\n([\s\S]*?)^```[ \t]*\r?$/gm)];
  if (matches.length !== 1) throw new Error("Expected exactly one autopilot-plan block");
  const raw = object(JSON.parse(matches[0][1]), ["version", "goal", "steps"]);
  if (raw.version !== 1 || !Array.isArray(raw.steps) || !raw.steps.length || raw.steps.length > MAX_STEPS) throw new Error("Invalid plan version or steps");
  const goal = text(raw.goal);
  const steps = raw.steps.map((entry): PlanStep => {
    const item = object(entry, ["id", "objective", "dependsOn", "files", "verify"]);
    const dependsOn = list(item.dependsOn).map(id);
    const files = list(item.files);
    const verify = list(item.verify).map(id);
    if (files.some((file) => !safeFile(file))) throw new Error("Unsafe file path");
    if (!verify.length || verify.some((check) => !checkIds.has(check))) throw new Error("Unknown or missing check");
    return Object.freeze({ id: id(item.id), objective: text(item.objective), dependsOn: Object.freeze(dependsOn), files: Object.freeze(files), verify: Object.freeze(verify) });
  });
  const byId = new Map(steps.map((step) => [step.id, step]));
  if (byId.size !== steps.length) throw new Error("Duplicate step");
  const visited = new Set<string>();
  const visiting = new Set<string>();
  const visit = (name: string) => {
    if (visiting.has(name)) throw new Error("Dependency cycle");
    if (visited.has(name)) return;
    const step = byId.get(name);
    if (!step) throw new Error("Unknown dependency");
    visiting.add(name);
    for (const dependency of step.dependsOn) visit(dependency);
    visiting.delete(name);
    visited.add(name);
  };
  for (const step of steps) visit(step.id);
  return Object.freeze({ version: 1 as const, goal, steps: Object.freeze(steps) });
}

/** State transitions are deliberately separate from execution and evidence collection. */
export function createRun(plan: Plan, startedAt: number) {
  const states = new Map(plan.steps.map((step) => [step.id, "pending" as StepState]));
  let state: RunState = "active";
  let current: string | undefined;
  let continuations = 0;
  let reason: string | undefined;
  const stop = (why: string) => { if (state === "active") { state = "stopped"; reason = why; current = undefined; } };
  const budget = (now: number) => {
    if (!Number.isFinite(now) || now < startedAt || now - startedAt >= 30 * 60 * 1000) stop("deadline");
    return state === "active";
  };
  const running = (id: string) => {
    if (state !== "active" || current !== id || states.get(id) !== "running") throw new Error("Stale step transition");
  };
  return {
    startNext(now: number): PlanStep | undefined {
      if (!budget(now)) return;
      if (current) throw new Error("Step already running");
      let changed = true;
      while (changed) {
        changed = false;
        for (const step of plan.steps) if (states.get(step.id) === "pending" && step.dependsOn.some((dep) => states.get(dep) === "blocked")) {
          states.set(step.id, "blocked"); changed = true;
        }
      }
      const next = plan.steps.find((step) => states.get(step.id) === "pending" && step.dependsOn.every((dep) => states.get(dep) === "verified"));
      if (next) { current = next.id; states.set(next.id, "running"); return next; }
      state = [...states.values()].every((s) => s === "verified") ? "verified" : "blocked";
    },
    block(id: string, why: string) { running(id); text(why); states.set(id, "blocked"); current = undefined; },
    verify(id: string, evidence: readonly string[]) {
      running(id);
      const step = plan.steps.find((item) => item.id === id)!;
      if (new Set(evidence).size !== evidence.length || evidence.length !== step.verify.length || step.verify.some((item) => !evidence.includes(item))) throw new Error("Missing verification evidence");
      states.set(id, "verified"); current = undefined;
    },
    continue(now: number): boolean {
      if (!budget(now)) return false;
      if (continuations >= 30) { stop("continuation limit"); return false; }
      continuations++;
      return true;
    },
    stop,
    status() { return { state, current, reason, continuations, steps: plan.steps.map((step) => ({ id: step.id, state: states.get(step.id)! })) }; },
  };
}
