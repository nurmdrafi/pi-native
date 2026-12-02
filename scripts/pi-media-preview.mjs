import { readFile, writeFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { parseArgs } from 'node:util';

const SIZE = 960;
const MAX_PIXELS = 24_000_000;
const BACKGROUND = '#eeeeee';
const FORMATS = new Set(['png', 'jpeg', 'webp', 'gif', 'tiff']);
const USAGE = 'Usage: pi-media-preview -o <new-preview.png> <image> ... (one to four images)';
const DIGITS = ['010110010010111', '111001111100111', '111001111001111', '101101111001001'];

// A 3x5 bitmap scaled 2x, so numbering needs no system fonts.
function label(index, left, top) {
  const input = Buffer.alloc(6 * 10 * 4);
  for (let y = 0; y < 10; y++) {
    for (let x = 0; x < 6; x++) {
      if (DIGITS[index][Math.floor(y / 2) * 3 + Math.floor(x / 2)] === '1') {
        input[(y * 6 + x) * 4 + 3] = 255;
      }
    }
  }
  return { input, raw: { width: 6, height: 10, channels: 4 }, left, top };
}

async function makePreview(sharp, paths, output) {
  const cols = paths.length === 1 ? 1 : 2;
  const rows = Math.ceil(paths.length / cols);
  const tiles = [];
  for (const path of paths) {
    try {
      const image = sharp(await readFile(path), { limitInputPixels: MAX_PIXELS });
      const { format } = await image.metadata();
      if (!FORMATS.has(format)) throw new Error('expected PNG, JPEG, WebP, GIF, or TIFF');
      tiles.push(await image.autoOrient().resize({
        width: SIZE / cols - 16,
        height: SIZE / rows - 32,
        fit: 'inside',
        withoutEnlargement: true,
      }).png().toBuffer({ resolveWithObject: true }));
    } catch (error) {
      throw new Error(`${path}: ${error.message}`);
    }
  }

  const cellWidth = Math.max(...tiles.map(({ info }) => info.width)) + 16;
  const overlays = [];
  let height = 0;
  for (let start = 0; start < tiles.length; start += cols) {
    const row = tiles.slice(start, start + cols);
    for (const [col, { data }] of row.entries()) {
      const left = col * cellWidth + 8;
      overlays.push(label(start + col, left, height + 6), { input: data, left, top: height + 24 });
    }
    height += Math.max(...row.map(({ info }) => info.height)) + 32;
  }
  const width = cellWidth * cols;
  const png = await sharp({ create: { width, height, channels: 3, background: BACKGROUND } })
    .composite(overlays).removeAlpha().png().toBuffer();
  await writeFile(output, png, { flag: 'wx' });
  console.log(`${output} (${width}x${height})`);
}

async function main() {
  let args;
  try {
    args = parseArgs({
      allowPositionals: true,
      options: {
        output: { type: 'string', short: 'o' },
        help: { type: 'boolean', short: 'h' },
      },
    });
    if (args.values.help) {
      console.log(USAGE);
      return 0;
    }
    if (args.positionals.length < 1 || args.positionals.length > 4) throw new Error('pass one to four images');
    if (!args.values.output || extname(args.values.output).toLowerCase() !== '.png') {
      throw new Error('specify a new .png output with -o');
    }
  } catch (error) {
    console.error(`pi-media-preview: ${error.message}\n${USAGE}`);
    return 2;
  }

  try {
    let sharp;
    try {
      ({ default: sharp } = await import('sharp'));
    } catch (error) {
      throw new Error(`cannot load sharp; run npm ci --ignore-scripts in the harness checkout (${error.message})`);
    }
    await makePreview(sharp, args.positionals, args.values.output);
    return 0;
  } catch (error) {
    console.error(`pi-media-preview: ${error.message}`);
    return 1;
  }
}

process.exitCode = await main();
