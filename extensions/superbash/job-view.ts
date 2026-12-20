import { Text, truncateToWidth, type TuiMouseEvent } from "@earendil-works/pi-tui";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";

type Result = { content: { type: string; text?: string }[]; structuredContent?: unknown; details?: unknown };
type Job = { command: string; startedAt: number; endedAt?: number; state: string;
  controller: AbortController; latest?: Result; result?: Result };

/** A separate live surface. Transcript entries and tool replies remain snapshots. */
export function createJobView(pi: ExtensionAPI, jobs: Map<string, Job>) {
  let ui: ExtensionContext["ui"] | undefined;
  let mounted = false;
  let redraw: (() => void) | undefined;
  let timer: ReturnType<typeof setInterval> | undefined;
  let selected: string | undefined;
  let page = 0;
  const expanded = new Set<string>();
  const diagnostics = new Map<string, string>();
  const updates = new Map<string, { text: string; at: number }>();
  const text = (job: Job) => (job.result ?? job.latest)?.content.filter(b => b.type === "text").map(b => b.text ?? "").join("\n") ?? "";
  const toggle = (id: string) => {
    const close = expanded.has(id);
    expanded.clear(); selected = close ? undefined : id; page = 0;
    if (!close) expanded.add(id);
    redraw?.();
  };
  const stop = () => { if (timer) clearInterval(timer); timer = undefined; };
  pi.on("session_start", (_e, ctx) => { if (ctx.mode === "tui") ui = ctx.ui; });
  pi.on("session_shutdown", () => { stop(); ui?.setWidget("superbash-jobs", undefined); ui = undefined; mounted = false; });
  return {
    get enabled() { return mounted; },
    changed() {
      if (!ui) return;
      if (!jobs.size) { stop(); if (mounted) ui.setWidget("superbash-jobs", undefined); mounted = false; return; }
      if (selected && !jobs.has(selected)) selected = undefined;
      for (const [id, job] of jobs) {
        const output = text(job);
        if (output && updates.get(id)?.text !== output) updates.set(id, { text: output, at: performance.now() });
        if (!diagnostics.has(id)) {
          const line = text(job).split("\n").find(s => /\b(?:Error:|AssertionError|FAIL\b|not ok\b)/.test(s));
          if (line) diagnostics.set(id, line);
        }
      }
      for (const id of updates.keys()) if (!jobs.has(id)) { updates.delete(id); diagnostics.delete(id); expanded.delete(id); }
      if (!mounted && jobs.size) {
        mounted = true;
        ui.setWidget("superbash-jobs", (tui, theme) => {
          redraw = () => tui.requestRender();
          let hitRows = new Map<number, string>();
          let pageRow: { y: number; nextX: number; current: number; max: number } | undefined;
          return {
            invalidate() {},
            render(width) {
              hitRows = new Map();
              pageRow = undefined;
              const lines = [theme.fg("muted", "Superbash jobs · click [+] · Ctrl+O history")];
              const entries = [...jobs.entries()];
              const active = entries.filter(([, job]) => job.state === "running");
              const complete = entries.filter(([, job]) => job.state !== "running").reverse()
                .sort((a, b) => Number(b[1].state === "failed") - Number(a[1].state === "failed"));
              const capacity = Math.max(1, Math.min(8, Math.floor((tui.terminal.rows - 10) / 4)));
              const visible = [...active, ...complete].slice(0, capacity);
              if (selected && !visible.some(([id]) => id === selected) && jobs.has(selected)) visible.push([selected, jobs.get(selected)!]);
              if (entries.length > visible.length) {
                const failed = entries.filter(([id, job]) => job.state === "failed" && !visible.some(([key]) => key === id)).length;
                lines.push(truncateToWidth(`${entries.length - visible.length} more jobs (${failed} failed) · Ctrl+O history`, width));
              }
              for (const [id, job] of visible) {
                const state = job.state === "running" && job.controller.signal.aborted ? "cancelling" : job.state;
                const elapsed = ((job.endedAt ?? performance.now()) - job.startedAt) / 1000;
                const code = (job.result?.structuredContent as { exit_code?: number } | undefined)?.exit_code;
                hitRows.set(lines.length, id);
                const testFailures = /\b(?:Test Files|Tests)\s+[1-9]\d*\s+failed\b/.test(text(job));
                const routine = state === "finished" && code === 0 && !testFailures && !expanded.has(id);
                const heading = `${expanded.has(id) ? '[-]' : '[+]'} ${state[0].toUpperCase() + state.slice(1)} · ${elapsed.toFixed(1)}s${code !== undefined ? ' · Exit ' + code : ''} · ${id.slice(0, 8)}`;
                lines.push(truncateToWidth(heading + (routine ? ' · $ ' + job.command.split("\n")[0] : ''), width));
                if (routine) continue;
                if (expanded.has(id)) {
                  const path = ((job.result ?? job.latest)?.details as { fullOutputPath?: string } | undefined)?.fullOutputPath;
                  const body = new Text("Executed command / submitted script\n" + job.command + "\nOutput\n" + (text(job) || "No output yet") +
                    (path ? "\nFull raw output: " + path : "") + "\nState " + state + (code !== undefined ? " · Exit " + code : ""), 0, 0).render(width);
                  const size = Math.max(3, Math.min(12, tui.terminal.rows - 12 - (visible.length - 1) * 4));
                  const max = Math.max(0, Math.ceil(body.length / size) - 1);
                  const current = Math.min(page, max);
                  lines.push(...body.slice(current * size, (current + 1) * size));
                  if (max > 0) {
                    const label = `[<] ${current + 1}/${max + 1} [>] · Ctrl+O full history`;
                    pageRow = { y: lines.length, nextX: label.indexOf("[>]"), current, max };
                    lines.push(truncateToWidth(label, width));
                  }
                } else {
                  lines.push(truncateToWidth("$ " + job.command.split("\n")[0], width));
                  const meaningful = text(job).split("\n").filter(s => s.trim() && !/^Command exited with code \d+$/.test(s));
                  const count = Math.max(1, Math.min(3, Math.floor((tui.terminal.rows - 10) / visible.length) - 3));
                  const tail = meaningful.slice(-count);
                  const diagnostic = diagnostics.get(id);
                  if (diagnostic && !tail.includes(diagnostic)) lines.push(truncateToWidth(diagnostic, width));
                  if (code === 0 && testFailures)
                    lines.push(truncateToWidth("Test failures reported in output", width));
                  const update = updates.get(id);
                  const age = Math.max(0, Math.floor((performance.now() - (update?.at ?? performance.now())) / 1000));
                  lines.push(truncateToWidth(tail.length ? `${job.state === "running" ? `Last output ${age}s ago` : 'Output'} · ${tail[0]}` : "No output yet", width));
                  for (const line of tail.slice(1)) lines.push(truncateToWidth(line, width));
                }
              }
              return lines.map(s => truncateToWidth(s, width));
            },
            handleMouse(event: TuiMouseEvent) {
              if (event.type !== "click" || event.button !== "left" || event.shift || event.alt || event.ctrl) return undefined;
              if (pageRow && event.y === pageRow.y) {
                const direction = event.x >= 0 && event.x < 3 ? -1
                  : event.x >= pageRow.nextX && event.x < pageRow.nextX + 3 ? 1 : 0;
                const next = Math.max(0, Math.min(pageRow.max, pageRow.current + direction));
                if (direction && next !== pageRow.current) { page = next; redraw?.(); return { handled: true, render: true }; }
                return undefined;
              }
              const id = hitRows.get(event.y);
              if (id && event.x >= 0 && event.x < 3) {
                toggle(id); return { handled: true, render: true };
              }
              return undefined;
            },
            dispose() { redraw = undefined; stop(); mounted = false; },
          };
        });
      }
      if ([...jobs.values()].some(j => j.state === "running")) {
        if (!timer) { timer = setInterval(() => redraw?.(), 1000); timer.unref?.(); }
      } else stop();
      redraw?.();
    },
  };
}
