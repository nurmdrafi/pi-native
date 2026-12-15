// Sprite coordinates and timings: https://github.com/openai/codex/tree/main/codex-rs/tui/src/pets
export const pets = ["Codex", "Dewey", "Fireball", "Rocky", "Seedy", "Stacky", "BSOD", "Null Signal"];
const cdn = "https://persistent.oaistatic.com/codex/pets/v1";
const frameWidth = 192;
const frameHeight = 208;
const sheetWidth = 8 * frameWidth;
const sheetHeight = 9 * frameHeight;
const maxBytes = 8 * 1024 * 1024;

const row = (index: number, count: number, regular: number, last: number) =>
  Array.from({ length: count }, (_, col) => ({ index: index * 8 + col, ms: col === count - 1 ? last : regular }));

export const tracks = {
  idle: [1680, 660, 660, 840, 840, 1920].map((ms, index) => ({ index, ms })),
  wave: row(3, 4, 140, 280),
  jump: row(4, 5, 140, 280),
  waiting: row(6, 6, 150, 260),
  running: row(7, 6, 120, 220),
  ready: row(8, 6, 150, 280),
};

// Download when showing the pet. Keep assets in memory, not in the checkout.
const loaded = new Map<string, Map<number, Buffer>>();

// Reuse completed previews and sprites without sharing another caller's abort signal.
export async function loadPet(name: string, signal: AbortSignal): Promise<Map<number, Buffer>> {
  if (!pets.includes(name)) throw new Error("Unknown Codex pet");
  signal.throwIfAborted();
  const cached = loaded.get(name);
  if (cached) return cached;
  const frames = await downloadPet(name, signal);
  signal.throwIfAborted();
  loaded.set(name, frames);
  return frames;
}

/** Drop cached sprites so a fresh download can be observed (used by tests). */
export function clearPetCache() { loaded.clear(); }

async function downloadPet(name: string, signal: AbortSignal): Promise<Map<number, Buffer>> {
  const id = name.toLowerCase().replaceAll(" ", "-");
  const { default: sharp } = await import("sharp");
  const response = await fetch(`${cdn}/${id}-spritesheet-v4.webp`, { signal, redirect: "error" });
  if (!response.ok || !response.body) throw new Error(`Sprite download failed (HTTP ${response.status})`);
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = response.body.getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) throw new Error("Sprite download exceeded 8 MiB");
      chunks.push(value);
    }
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
  const sheet = sharp(Buffer.concat(chunks), { limitInputPixels: sheetWidth * sheetHeight });
  const meta = await sheet.metadata();
  if (meta.format !== "webp" || meta.width !== sheetWidth || meta.height !== sheetHeight || (meta.pages ?? 1) !== 1) {
    throw new Error("Unexpected Codex spritesheet format");
  }
  const frames = new Map<number, Buffer>();
  for (const { index } of Object.values(tracks).flat()) {
    signal.throwIfAborted();
    frames.set(index, await sheet.clone().extract({
      left: (index % 8) * frameWidth, top: Math.floor(index / 8) * frameHeight,
      width: frameWidth, height: frameHeight,
    }).png().toBuffer());
  }
  return frames;
}

// Preserve the actual artwork on terminals without native image support.
export async function blockFrames(frames: Map<number, Buffer>) {
  const output = new Map<number, string[]>();
  for (const [index, png] of frames) output.set(index, await blockFrame(png));
  return output;
}

// Render one sprite frame as colored half-block art for previews.
export async function blockFrame(png: Buffer): Promise<string[]> {
  const { default: sharp } = await import("sharp");
  const size = 12;
  const data = await sharp(png).resize(size, size, { fit: "contain", background: "transparent" })
    .ensureAlpha().raw().toBuffer();
  const color = (x: number, y: number, plane: number) => {
    const i = (y * size + x) * 4;
    return data[i + 3] < 96 ? "" : `\x1b[${plane};2;${data[i]};${data[i + 1]};${data[i + 2]}m`;
  };
  return Array.from({ length: size / 2 }, (_, y) => {
    let line = "";
    for (let x = 0; x < size; x++) {
      const top = color(x, y * 2, 38);
      const bottom = color(x, y * 2 + 1, top ? 48 : 38);
      line += top ? `${top}${bottom}▀\x1b[0m` : bottom ? `${bottom}▄\x1b[0m` : " ";
    }
    return line;
  });
}
