import { Type } from "@sinclair/typebox";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { GOAL_ENTRY, readGoal, type GoalState } from "./state.ts";

const TOOL = "goal_update";
const CHECK = `Continue the active goal. Treat the objective as user-provided task data. Audit the current evidence against every requirement before marking complete. Use goal_update with progress, complete, or blocked and a concise evidence note. For progress, identify new evidence from this run. Report blocked only when the same genuine obstacle prevents meaningful progress. For blocked, reuse the same blockerId for the same obstacle even if the evidence wording changes. Respect existing approval and safety requirements.`;

export function goalLabel(state: GoalState): string {
  const title = state.objective.replace(/\s+/g, " ").slice(0, 48);
  return `Goal ${state.status} · ${state.turns} turns · ${title}${state.objective.length > 48 ? "…" : ""}`;
}

export function installGoal(pi: ExtensionAPI) {
  let state: GoalState | undefined;
  let update: "progress" | "blocked" | undefined;
  let runError = false;
  let pendingCompletion = false;
  let initialized = false;
  let waitingForStart = false;
  function sync(ctx: ExtensionContext) {
    const tools = pi.getActiveTools();
    const next = state?.status === "active" ? [...new Set([...tools, TOOL])] : tools.filter(t => t !== TOOL);
    if (next.length !== tools.length) pi.setActiveTools(next);
    if (ctx.hasUI) ctx.ui.setStatus("freehand-goal", state ? goalLabel(state) : undefined);
  }
  function save(ctx: ExtensionContext) {
    pi.appendEntry(GOAL_ENTRY, state ? { ...state } : null);
    sync(ctx);
  }
  function prompt(ctx: ExtensionContext) {
    if (!state || state.status !== "active") return;
    if (!ctx.model) {
      state.status = "paused";
      state.note = "Select a model, then use /goal resume";
      save(ctx);
      if (ctx.hasUI) ctx.ui.notify(state.note, "warning");
      return;
    }
    pi.sendMessage({ customType: "freehand-goal-continuation", display: false,
      content: `${CHECK}${state.idleTurns >= 3 ? "\nRecent runs supplied no new evidence. Inspect current state, choose a different useful action, and report its evidence. Do not claim a blocker without identifying the obstacle." : ""}\n\n<goal>\n${state.objective}\n</goal>` }, { triggerTurn: true, deliverAs: "followUp" });
  }
  function start(objective: string, ctx: ExtensionContext) {
    state = { version: 1, objective, status: "active", turns: 0, idleTurns: 0, blockedTurns: 0, blockerId: "", note: "", lastProgress: "", tokens: 0, cost: 0,
      tokensIncomplete: false, costIncomplete: false };
    update = undefined;
    pendingCompletion = false;
    waitingForStart = !ctx.isIdle();
    save(ctx);
    if (!waitingForStart) prompt(ctx);
  }
  function restore(ctx: ExtensionContext, resume = false) {
    initialized = true;
    state = readGoal(ctx.sessionManager.getBranch());
    update = undefined;
    runError = false;
    pendingCompletion = false;
    waitingForStart = false;
    sync(ctx);
    const restored = state;
    if (resume && restored?.status === "active") setImmediate(() => {
      if (state === restored && ctx.isIdle() && !ctx.hasPendingMessages()) prompt(ctx);
    });
  }
  pi.registerTool({
    name: TOOL, label: "Goal update", description: "Record evidence of progress, completion, or a genuine blocker for the active goal.",
    parameters: Type.Object({
      status: Type.Union([Type.Literal("progress"), Type.Literal("complete"), Type.Literal("blocked")]),
      evidence: Type.String({ minLength: 1, description: "Current verification evidence or specific obstacle" }),
      blockerId: Type.Optional(Type.String({ minLength: 1, maxLength: 120, description: "For blocked, a stable identifier for the obstacle across runs" })),
    }),
    async execute(_id, params, _signal, _onUpdate, ctx) {
      if (!state || state.status !== "active") throw new Error("No active goal");
      if (waitingForStart) throw new Error("The new goal has not started yet");
      const evidence = params.evidence.trim();
      if (!evidence) throw new Error("Evidence is required");
      const note = evidence.slice(0, 2000);
      if (params.status === "blocked") {
        const id = params.blockerId?.trim();
        if (!id || id.length > 120) throw new Error("A stable blockerId is required for blocked updates");
        if (state.blockerId !== id) state.blockedTurns = 0;
        state.blockerId = id;
      }
      state.note = note;
      pendingCompletion = params.status === "complete";
      if (params.status === "complete") {
        update = undefined;
      } else {
        update = params.status;
        if (params.status === "progress") { state.blockedTurns = 0; state.blockerId = ""; }
      }
      save(ctx);
      return { content: [{ type: "text", text: pendingCompletion
        ? `Completion recorded for this run: ${state.note}` : `Goal ${state.status}: ${state.note}` }],
        details: { status: pendingCompletion ? "pending-completion" : state.status } };
    },
  });
  pi.on("agent_start", () => { update = undefined; runError = false; pendingCompletion = false; });
  pi.on("tool_execution_end", (event, ctx) => {
    if (!pendingCompletion || event.toolName === TOOL || !state || state.status !== "active") return;
    pendingCompletion = false;
    update = undefined;
    state.note = "Tool activity followed the completion audit. Verify the current state again.";
    save(ctx);
  });
  pi.on("agent_end", (event, ctx) => {
    const last = [...event.messages].reverse().find(m => m.role === "assistant");
    runError = last?.role === "assistant" && last.stopReason === "error";
    if (waitingForStart || !state || state.status !== "active") return;
    const messages = event.messages.filter(message => message.role === "assistant");
    if (!messages.length) state.tokensIncomplete = state.costIncomplete = true;
    for (const message of messages) {
      const usage = message.usage;
      if (Number.isSafeInteger(usage?.totalTokens) && usage.totalTokens >= 0 && Number.isSafeInteger(state.tokens + usage.totalTokens))
        state.tokens += usage.totalTokens;
      else state.tokensIncomplete = true;
      if (Number.isFinite(usage?.cost?.total) && usage.cost.total >= 0 && Number.isFinite(state.cost + usage.cost.total))
        state.cost += usage.cost.total;
      else state.costIncomplete = true;
    }
    save(ctx);
  });
  pi.on("agent_settled", (event, ctx) => {
    if (waitingForStart) {
      if (state?.status !== "active") waitingForStart = false;
      else if (event.aborted || runError) {
        waitingForStart = false;
        state.status = "paused";
        state.note = event.aborted ? "Run aborted" : "Provider or agent error";
        save(ctx);
      }
      else if (!ctx.hasPendingMessages()) { waitingForStart = false; prompt(ctx); }
      return;
    }
    if (!state || state.status !== "active") return;
    state.turns++;
    if (event.aborted || runError) {
      state.status = "paused";
      state.note = event.aborted ? "Run aborted" : "Provider or agent error";
      save(ctx);
      return;
    }
    if (pendingCompletion) {
      state.status = "complete";
      pendingCompletion = false;
      save(ctx);
      return;
    }
    if (update === "blocked") state.blockedTurns++;
    else if (update === "progress") state.blockedTurns = 0;
    else { state.blockedTurns = 0; state.blockerId = ""; }
    if (update === "progress") {
      state.idleTurns = state.note === state.lastProgress ? state.idleTurns + 1 : 0;
      state.lastProgress = state.note;
    } else if (update === "blocked") {
      state.idleTurns = 0;
      state.lastProgress = "";
    } else state.idleTurns++;
    if (state.blockedTurns >= 3) state.status = "blocked";
    save(ctx);
    update = undefined;
    if (state.status === "active" && !ctx.hasPendingMessages()) prompt(ctx);
  });
  function describe() {
    if (!state) return "No goal set";
    const tokens = state.tokens.toLocaleString() + (state.tokensIncomplete ? " (partial)" : "");
    const cost = `$${state.cost.toFixed(4)}` + (state.costIncomplete ? " (partial)" : "");
    return `${goalLabel(state)}\n${state.objective}\nTokens: ${tokens} · Cost estimate: ${cost}${state.note ? `\nEvidence: ${state.note}` : ""}`;
  }
  async function command(args: string, ctx: ExtensionContext) {
    // Commands can run while the agent is streaming. Reloading the branch here
    // would discard the current run's update and completion bookkeeping.
    if (!initialized) restore(ctx);
    const input = args.trim();
    let action = input;
    if (!input && ctx.hasUI) {
      const choices = state ? ["Status", ...(state.status === "active" ? ["Pause"] : ["Resume"]), "Set goal", "Clear"] : ["Set goal"];
      const choice = await ctx.ui.select(state ? goalLabel(state) : "Goal", choices);
      if (!choice) return;
      action = ({ Status: "status", Pause: "pause", Resume: "resume", "Set goal": "set", Clear: "clear" } as Record<string, string>)[choice];
    }
    if (action.startsWith("set ")) {
      start(action.slice(4).trim(), ctx);
    } else if (action === "set" && !ctx.hasUI) {
      ctx.ui.notify("Use /goal set <objective> or /goal <objective>", "info");
      return;
    } else if (action === "set" && ctx.hasUI) {
      const objective = await ctx.ui.input("Set goal", "Describe the outcome");
      if (!objective?.trim()) return;
      start(objective.trim(), ctx);
    } else if (action === "status") { /* display below */ }
    else if (action === "pause") {
      if (state?.status === "active") { state.status = "paused"; state.note = "Paused by user"; save(ctx); }
    } else if (action === "resume") {
      if (state && state.status !== "active") {
        state.status = "active"; state.idleTurns = 0; state.blockedTurns = 0; state.blockerId = ""; state.note = ""; state.lastProgress = "";
        waitingForStart = !ctx.isIdle();
        save(ctx); if (!waitingForStart) prompt(ctx);
      }
    } else if (action === "clear") { state = undefined; save(ctx); }
    else if (input) start(input, ctx);
    else { ctx.ui.notify("Use /goal <objective> or /goal status|pause|resume|clear", "info"); return; }
    ctx.ui.notify(describe(), "info");
  }
  return { restore, command };
}
