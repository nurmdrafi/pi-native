// Permission-gate cases for rules.editAnchorGuard.
// Split out of tests/permission-gate.test.mjs; attribution is by section,
// so a new case belongs in the module of the rule it primarily asserts.
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { execSync, spawnSync } from "node:child_process";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";
import { gate, rc, lineText, read, edit, editApplied, editsApplied, bash, runBash, write, approveUi, compact, tmp, fileA, fileB, elidedReadC3, hydrate, nextId, getHydT, setHydT } from "../../../harness/helpers.mjs";

/** A replayed whole-file piread (300 lines) as head-tail compaction renders
 * it: head 1–20, marker, tail 281–300, with piread's structured omissions[]. */
const compactedWholeFile = (total) => {
  const head = Array.from({ length: 20 }, (_, i) => `line ${i + 1}`);
  const tail = Array.from({ length: 20 }, (_, i) => `line ${total - 19 + i}`);
  const chars = Array.from({ length: total - 40 }, (_, i) => `line ${21 + i}`)
    .reduce((n, l) => n + l.length + 1, 0) - 1;
  return {
    text: [...head, "", `[... omitted ${chars} chars / ${total - 40} lines ...]`, "", ...tail].join("\n"),
    details: {
      compaction: {
        strategy: "head-tail",
        originalChars: chars + 420,
        visibleChars: 420,
        omittedChars: chars,
        omissions: [{ startLine: 21, endLine: total - 20, chars, lines: total - 40 }],
        partial: false,
      },
    },
  };
};

export const cases = [
  [
    "Phase 1: live broad-read spans allow visible anchors and targeted reads unblock omitted anchors",
    "pass",
    async (pi) => {
      const f = join(tmp, "broad-anchor-live.ts");
      writeFileSync(f, "line 1\nline 2\nline 3\n");
      const first = await read(pi, f, {}, {
        outputLines: 3,
        totalLines: 3,
        broadRead: { windows: [[1, 2]], totalLines: 3, nextOffset: 3 },
      });
      if (first.blocked) return first;
      const visible = await editsApplied(pi, f, [
        { oldText: "line 2", newText: "line 2 visible" },
      ]);
      if (visible.blocked) return visible;
      const omitted = await edit(pi, f, [
        { oldText: "line 3", newText: "line 3 edited" },
      ]);
      if (!omitted.blocked || !/^Anchor Guard \(Unread\)/.test(omitted.reason))
        throw new Error(`omitted broad-read anchor must block: ${omitted.reason}`);
      const remedy = await read(pi, f, { offset: 3, limit: 1 }, { outputLines: 1 });
      if (remedy.blocked) throw new Error(`targeted remedy must pass: ${remedy.reason}`);
      return editsApplied(pi, f, [
        { oldText: "line 3", newText: "line 3 edited" },
      ]);
    },
  ],
  [
    "Phase 1: resumed broad-read spans do not invent omitted anchor visibility",
    "pass",
    async (pi) => {
      const f = join(tmp, "broad-anchor-resume.ts");
      writeFileSync(f, "line 1\nline 2\nline 3\n");
      const future = new Date(Date.now() + 60_000).toISOString();
      await hydrate(pi, [
        { id: "b1", call: "piread", callId: "bc1", path: f, ts: future },
        {
          id: "b2",
          resultFor: "bc1",
          tool: "piread",
          text: "line 1\nline 2\n[More lines in file. Use offset=3 to continue.]",
          details: {
            broadRead: { windows: [[1, 2]], totalLines: 3, nextOffset: 3 },
          },
        },
      ]);
      const omitted = await edit(pi, f, [
        { oldText: "line 3", newText: "line 3 edited" },
      ]);
      if (!omitted.blocked || !/^Anchor Guard \(Unread\)/.test(omitted.reason))
        throw new Error(`resumed omitted anchor must block: ${omitted.reason}`);
      const remedy = await read(pi, f, { offset: 3, limit: 1 }, { outputLines: 1 });
      if (remedy.blocked) throw new Error(`resumed remedy must pass: ${remedy.reason}`);
      return editsApplied(pi, f, [
        { oldText: "line 3", newText: "line 3 edited" },
      ]);
    },
  ],
  // ---- C2/C3 resume hydration (2026-12-04, Phase 2 measurement): a replayed
  // compacted whole-file read certifies only its rendered head and tail runs ----
  [
    "C2/C3: resume hydration keeps visible anchors of a compacted whole-file read readable",
    "pass",
    async (pi) => {
      const f = join(tmp, "r1c3-resume-visible.ts");
      writeFileSync(f, lineText(300));
      const future = new Date(Date.now() + 60_000).toISOString();
      await hydrate(pi, [
        { id: "rv1", call: "piread", callId: "rvc1", path: f, ts: future },
        { id: "rv2", resultFor: "rvc1", tool: "piread", ...compactedWholeFile(300) },
      ]);
      return editsApplied(pi, f, [
        { oldText: "line 2", newText: "line 2 edited" },
      ]);
    },
  ],
  [
    "C2/C3: resume hydration keeps the compacted middle unread until the targeted read",
    "pass",
    async (pi) => {
      const f = join(tmp, "r1c3-resume-gap.ts");
      writeFileSync(f, lineText(300));
      const future = new Date(Date.now() + 60_000).toISOString();
      await hydrate(pi, [
        { id: "rg1", call: "piread", callId: "rgc1", path: f, ts: future },
        { id: "rg2", resultFor: "rgc1", tool: "piread", ...compactedWholeFile(300) },
      ]);
      const blocked = await edit(pi, f, [
        { oldText: "line 255", newText: "line 255 edited" },
      ]);
      if (!blocked.blocked)
        throw new Error("resumed gap-anchored edit must block (omitted lines never entered context)");
      if (!/^Anchor Guard \(Unread\)/.test(blocked.reason))
        throw new Error(`wrong reason class: ${blocked.reason}`);
      const remedy = await read(pi, f, { offset: 255, limit: 1 }, { outputLines: 1 });
      if (remedy.blocked)
        throw new Error(`remedy sub-read must not be a re-read after resume: ${remedy.reason}`);
      return editsApplied(pi, f, [
        { oldText: "line 255", newText: "line 255 edited" },
      ]);
    },
  ],
  // ---- C2/C3 (2026-10-27): the compaction dead-zone — a gap-anchored edit
  // blocks with a sanctioned sub-window remedy, never a rule deadlock ----
  [
    "C2/C3: gap-anchored edit blocks with the sanctioned sub-window remedy",
    "blocked",
    async (pi) => {
      const f = join(tmp, "r1c3.ts");
      writeFileSync(f, lineText(300));
      const read1 = await elidedReadC3(pi, f);
      if (read1.blocked) return read1;
      const got = await edit(pi, f, [
        { oldText: "line 255", newText: "line 255 edited" },
      ]);
      if (!got.blocked)
        throw new Error("gap-anchored edit must block (uncertified anchor)");
      if (!/^Anchor Guard \(Unread\)/.test(got.reason))
        throw new Error(`wrong reason class: ${got.reason}`);
      if (!/read lines 255–255 .*permitted/.test(got.reason))
        throw new Error(`remedy must sanction the sub-window read: ${got.reason}`);
      return got;
    },
  ],
  [
    "C2/C3: full cycle — gap block, remedy sub-read (not a re-read), edit passes",
    "pass",
    async (pi) => {
      const f = join(tmp, "r1c3-cycle.ts");
      writeFileSync(f, lineText(300));
      const read1 = await elidedReadC3(pi, f);
      if (read1.blocked) return read1;
      const blocked = await edit(pi, f, [
        { oldText: "line 255", newText: "line 255 edited" },
      ]);
      if (!blocked.blocked)
        throw new Error("gap-anchored edit must block before the remedy read");
      const remedy = await read(pi, f, { offset: 255, limit: 1 }, { outputLines: 1 });
      if (remedy.blocked)
        throw new Error(`remedy sub-read must not be a re-read: ${remedy.reason}`);
      return editsApplied(pi, f, [
        { oldText: "line 255", newText: "line 255 edited" },
      ]);
    },
  ],
  [
    "C2/C3: twin — edit anchored in the rendered head still passes",
    "pass",
    async (pi) => {
      const f = join(tmp, "r1c3-head.ts");
      writeFileSync(f, lineText(300));
      const read1 = await elidedReadC3(pi, f);
      if (read1.blocked) return read1;
      return editsApplied(pi, f, [
        { oldText: "line 230", newText: "line 230 edited" },
      ]);
    },
  ],
  [
    "C2/C3: multi-edit — one block names only the gap anchor; one remedy read unblocks all",
    "pass",
    async (pi) => {
      const f = join(tmp, "r1c3-multi.ts");
      writeFileSync(f, lineText(300));
      const read1 = await elidedReadC3(pi, f);
      if (read1.blocked) return read1;
      const edits = [
        { oldText: "line 230", newText: "line 230 edited" },
        { oldText: "line 255", newText: "line 255 edited" },
      ];
      const got = await edit(pi, f, edits);
      if (!got.blocked) throw new Error("multi-edit with a gap anchor must block");
      if (!/edits\[1\] targets lines 255–255/.test(got.reason))
        throw new Error(`block must name the gap anchor: ${got.reason}`);
      if (/edits\[0\]/.test(got.reason))
        throw new Error(`head anchor must not be flagged: ${got.reason}`);
      const remedy = await read(pi, f, { offset: 255, limit: 1 }, { outputLines: 1 });
      if (remedy.blocked)
        throw new Error(`remedy sub-read must not be a re-read: ${remedy.reason}`);
      return editsApplied(pi, f, edits);
    },
  ],
];
