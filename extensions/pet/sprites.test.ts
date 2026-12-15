import assert from "node:assert/strict";
import { test } from "node:test";
import sharp from "sharp";
import { blockFrames, clearPetCache, loadPet, pets, tracks } from "./sprites.ts";

test("the official catalog defaults to Codex and extracts frames in place", async (t) => {
  const pixels = Buffer.alloc(1536 * 1872 * 4);
  // Mark the top-left pixel of the review row in an otherwise transparent sheet.
  pixels.set([255, 32, 16, 255], 8 * 208 * 1536 * 4);
  const webp = await sharp(pixels, { raw: { width: 1536, height: 1872, channels: 4 } })
    .webp({ lossless: true }).toBuffer();
  const fetch = t.mock.method(globalThis, "fetch", async () => new Response(webp));
  const signal = new AbortController().signal;
  const frames = await loadPet(pets[0], signal);
  assert.equal(fetch.mock.calls[0].arguments[0],
    "https://persistent.oaistatic.com/codex/pets/v1/codex-spritesheet-v4.webp");
  assert.equal(frames.size, Object.values(tracks).flat().length);
  const frame = await sharp(frames.get(tracks.ready[0].index)!).raw().toBuffer();
  assert.deepEqual([...frame.subarray(0, 4)], [255, 32, 16, 255]);
  const blocks = await blockFrames(frames);
  assert.equal(blocks.get(0)?.length, 6);
  assert.equal(blocks.get(0)?.[0], " ".repeat(12));
});

test("unknown pets never fetch and invalid sheet dimensions are rejected", async (t) => {
  clearPetCache();
  const small = await sharp({ create: { width: 2, height: 2, channels: 4, background: "red" } })
    .webp().toBuffer();
  const fetch = t.mock.method(globalThis, "fetch", async () => new Response(small));
  const signal = new AbortController().signal;
  await assert.rejects(loadPet("unknown", signal), /Unknown Codex pet/);
  assert.equal(fetch.mock.callCount(), 0);
  await assert.rejects(loadPet("Codex", signal), /Unexpected Codex spritesheet format/);
});
