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
];
export const cases = Object.freeze(fixtures.map(({ id, eol, initial, live, final, allowDirectRecovery = false }) => {
  const encode = (lines) => lines.join(eol) + eol;
  return Object.freeze({ id, initial: encode(initial), live: live && encode(live), final: encode(final), allowDirectRecovery });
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
