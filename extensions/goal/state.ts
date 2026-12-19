import type { SessionEntry } from "@earendil-works/pi-coding-agent";

export const GOAL_ENTRY = "freehand-goal-v1";
export type GoalState = {
  version: 1;
  objective: string;
  status: "active" | "paused" | "blocked" | "complete";
  turns: number;
  idleTurns: number;
  blockedTurns: number;
  blockerId: string;
  note: string;
  lastProgress: string;
  tokens: number;
  cost: number;
  tokensIncomplete: boolean;
  costIncomplete: boolean;
};

export function readGoal(entries: readonly SessionEntry[]): GoalState | undefined {
  for (let i = entries.length - 1; i >= 0; i--) {
    const entry = entries[i];
    if (entry.type !== "custom" || entry.customType !== GOAL_ENTRY) continue;
    const s = entry.data as Partial<GoalState> | null | undefined;
    if (!s || s.version !== 1 || typeof s.objective !== "string" || !s.objective.trim() ||
        !["active", "paused", "blocked", "complete"].includes(s.status ?? "") ||
        ![s.turns, s.idleTurns, s.blockedTurns].every(n => Number.isSafeInteger(n) && n! >= 0) ||
        typeof s.note !== "string") return undefined;
    return { ...s, blockerId: typeof s.blockerId === "string" ? s.blockerId : "",
      lastProgress: typeof s.lastProgress === "string" ? s.lastProgress : "",
      tokensIncomplete: s.tokensIncomplete === true || !Number.isSafeInteger(s.tokens) || s.tokens! < 0,
      costIncomplete: s.costIncomplete === true || typeof s.cost !== "number" || !Number.isFinite(s.cost) || s.cost < 0,
      tokens: Number.isSafeInteger(s.tokens) && s.tokens! >= 0 ? s.tokens : 0,
      cost: typeof s.cost === "number" && Number.isFinite(s.cost) && s.cost >= 0 ? s.cost : 0 } as GoalState;
  }
  return undefined;
}
