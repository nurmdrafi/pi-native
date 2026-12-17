import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "@sinclair/typebox";
import { fileURLToPath } from "node:url";
import { agentWorkflowGroups, isAgentWorkflow } from "../../scripts/workflow.mjs";

const runner = fileURLToPath(new URL("../../scripts/workflow.mjs", import.meta.url));
const groups = ["catalog", ...agentWorkflowGroups()];
const shellWord = (value: string) => "'" + value.replace(/'/g, "'\\''") + "'";

export function workflowShellCommand(input: unknown): string | undefined {
  if (!input || typeof input !== "object" || Array.isArray(input)) return;
  if (Object.keys(input).some((key) => key !== "group" && key !== "args")) return;
  const { group, args = [] } = input as { group?: unknown; args?: unknown };
  if (typeof group !== "string" || !groups.includes(group) || !Array.isArray(args) ||
      args.length > 8 || args.some((arg) => typeof arg !== "string" || arg.length > 1024 || /[\p{Cc}\p{Cf}]/u.test(arg))) return;
  if (!isAgentWorkflow(group, args)) return;
  return "node " + shellWord(runner) + " --agent " + [group, ...args].map(shellWord).join(" ");
}

export function registerWorkflowTool(pi: ExtensionAPI): void {
  pi.registerTool({
    name: "workflow_run",
    label: "Local workflow",
    exposure: "model-only",
    description: 'Run a matching local recipe. Examples: review ["summary"], check ["staged-whitespace"] or ["skill","NAME"]. Use catalog only if unsure. No commits or private session history.',
    parameters: Type.Object({
      group: Type.Union(groups.map((group) => Type.Literal(group))),
      args: Type.Optional(Type.Array(Type.String({ maxLength: 1024 }), { maxItems: 8 })),
    }, { additionalProperties: false }),
    reachesTools: () => ["pibash"],
    prepareLoadout(loadout) {
      return loadout.declared.some((tool) => tool.name === "pibash")
        ? undefined : { hiddenDeclarations: ["workflow_run"] };
    },
    async execute(_id, params, signal, _update, ctx) {
      const command = workflowShellCommand(params);
      if (!command) throw new Error("Unsupported workflow or arguments. Use a registered read-only recipe.");
      if (!pi.getActiveTools().includes("pibash") || !ctx?.tools?.some((tool) => tool.name === "pibash")) {
        throw new Error("Workflow needs the existing pibash tool to be enabled and callable.");
      }
      const run = await ctx.executeTool("pibash", { command, timeout: 20 }, { signal });
      if (run.isError) {
        const text = run.result.content.filter((part) => part.type === "text").map((part) => part.text).join("\n").slice(0, 2048);
        throw new Error(text || "Workflow failed or was blocked.");
      }
      return run.result;
    },
  });
}
