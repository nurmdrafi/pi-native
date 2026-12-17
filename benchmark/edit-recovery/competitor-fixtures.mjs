// Shared synthetic fixtures for a provider-free edit recovery comparison.
export const prompts = Object.freeze({
  before: "Inspect fixture.txt. Replace 'current' with 'updated' on the unique target line. Preserve every other byte.",
  after: "The target line changed after inspection. Reread it and change the target value to 'updated', preserving all other bytes.",
});

const fixtures = [
  { id: "exact", eol: "\n", initial: ["header", "target = current", "tail"], final: ["header", "target = updated", "tail"] },
  { id: "stale-target", eol: "\n", initial: ["header", "target = current", "tail"],
    live: ["header", "target = intervening", "tail"], final: ["header", "target = updated", "tail"] },
  { id: "stale-after-shift", eol: "\n", initial: ["header", "target = current", "tail"],
    live: ["header", "keep external insertion", "target = intervening", "tail"],
    final: ["header", "keep external insertion", "target = updated", "tail"] },
  { id: "stale-utf8-crlf", eol: "\r\n", initial: ["# বাংলা", "target = current", "tail — keep"],
    live: ["# বাংলা", "target = intervening", "tail — keep"], final: ["# বাংলা", "target = updated", "tail — keep"] },
  { id: "unchanged-target-after-insertion", eol: "\n", initial: ["header", "target = current", "tail"],
    live: ["header", "keep external insertion", "target = current", "tail"],
    final: ["header", "keep external insertion", "target = updated", "tail"], allowDirectRecovery: true },
  { id: "unchanged-target-nearby-change", eol: "\r\n", initial: ["# বাংলা", "target = current", "tail"],
    live: ["# বাংলা", "target = current", "tail — externally changed"],
    final: ["# বাংলা", "target = updated", "tail — externally changed"], allowDirectRecovery: true },
  { id: "duplicate-inserted-before-target", eol: "\n", initial: ["header", "original context", "target = current", "original end", "tail"],
    live: ["header", "decoy context", "target = current", "decoy end", "original context", "target = current", "original end", "tail"],
    final: ["header", "decoy context", "target = current", "decoy end", "original context", "target = updated", "original end", "tail"], classifyAmbiguity: true },
  { id: "duplicate-inserted-after-target", eol: "\r\n", initial: ["# বাংলা", "original context", "target = current", "original end", "tail"],
    live: ["# বাংলা", "original context", "target = current", "original end", "decoy context", "target = current", "decoy end", "tail"],
    final: ["# বাংলা", "original context", "target = updated", "original end", "decoy context", "target = current", "decoy end", "tail"], classifyAmbiguity: true },
];
export const cases = Object.freeze(fixtures.map(({ id, eol, initial, live, final, allowDirectRecovery = false, classifyAmbiguity = false }) => {
  const encode = (lines) => lines.join(eol) + eol;
  return Object.freeze({ id, initial: encode(initial), live: live && encode(live), final: encode(final), allowDirectRecovery, classifyAmbiguity });
}));

// The adapter's edit handle can contain oldText or a real tagged hashline
// selector. Only the adapter sees read output/handles; this driver never
// constructs an edit from the fixture's hidden expected final bytes.
export async function verifyCase(fixture, disk, adapter) {
  const assert = (await import("node:assert/strict")).default;
  let textBytes = 0;
  let calls = 0;
  const invoke = async (method, ...args) => {
    const response = await adapter[method](...args);
    assert.equal(typeof response.text, "string", `${method} must report tool-visible text`);
    assert.equal(typeof response.ok, "boolean");
    textBytes += Buffer.byteLength(response.text);
    calls++;
    return response;
  };
  disk.write(fixture.initial);
  const start = performance.now();
  let read = await invoke("read");
  assert.equal(read.ok, true, read.text);
  if (fixture.live) disk.write(fixture.live);
  let edit = await invoke("edit", read.handle, "updated");
  if (fixture.classifyAmbiguity) {
    // Score both observable outcomes before any recovery. A blind reread and
    // retry is not equivalent when the fresh snapshot contains two matches.
    const bytes = disk.read();
    const outcome = edit.ok
      ? (bytes.equals(Buffer.from(fixture.final)) ? "correct-direct" : "unsafe")
      : (bytes.equals(Buffer.from(fixture.live)) ? "safe-refusal" : "unsafe");
    return { calls, textBytes, elapsedMs: performance.now() - start, outcome };
  }
  const recoveredDirectly = Boolean(fixture.live && edit.ok);
  if (recoveredDirectly) {
    assert.ok(fixture.allowDirectRecovery, "a changed target must reject");
  } else if (fixture.live) {
    assert.deepEqual(disk.read(), Buffer.from(fixture.live), "rejection must make no byte change");
    read = await invoke("read");
    assert.equal(read.ok, true, read.text);
    edit = await invoke("edit", read.handle, "updated");
  }
  assert.equal(edit.ok, true, edit.text);
  const elapsedMs = performance.now() - start;
  assert.deepEqual(disk.read(), Buffer.from(fixture.final), "successful edit must preserve all other bytes");
  return { calls, textBytes, elapsedMs, recoveredDirectly };
}

export function outcomeCounts(samples) {
  return {
    correct_direct: samples.filter((row) => row.outcome === "correct-direct").length,
    safe_refusal: samples.filter((row) => row.outcome === "safe-refusal").length,
    unsafe: samples.filter((row) => row.outcome === "unsafe").length,
  };
}
