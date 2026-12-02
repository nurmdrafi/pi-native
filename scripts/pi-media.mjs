import { execFile } from 'node:child_process';
import { lstat, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, extname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs, promisify } from 'node:util';

const exec = promisify(execFile);
const usage = `Usage: node scripts/pi-media.mjs pdf-text <input.pdf> -o <new.txt> [--pages N[:M]]
       node scripts/pi-media.mjs capture <recipe.mjs> [--preview <new.png>]`;

function outputPath(cwd, name, ext) {
  if (typeof name !== 'string' || extname(name).toLowerCase() !== ext) {
    throw new Error(`specify a new ${ext} output`);
  }
  return resolve(cwd, name);
}

async function requireNew(path) {
  try {
    await lstat(path);
  } catch (error) {
    if (error.code === 'ENOENT') return;
    throw error;
  }
  throw new Error(`${path} already exists`);
}

async function pdfText(source, options) {
  const output = outputPath(process.cwd(), options.output, '.txt');
  const args = ['-layout', '-enc', 'UTF-8'];
  if (options.pages !== undefined) {
    const match = /^([1-9]\d*)(?::([1-9]\d*))?$/.exec(options.pages);
    const first = Number(match?.[1]);
    const last = Number(match?.[2] ?? first);
    if (!Number.isSafeInteger(first) || !Number.isSafeInteger(last) || last < first) {
      throw new Error('--pages must be N or N:M, in ascending order');
    }
    args.push('-f', String(first), '-l', String(last));
  }
  await requireNew(output);
  const { stdout } = await exec('pdftotext', [...args, resolve(source), '-'], { maxBuffer: 16 * 1024 * 1024 })
    .catch((error) => {
      if (error.code === 'ENOENT') throw new Error('pdftotext not found on PATH (Poppler)');
      throw error;
    });
  if (!stdout.trim()) throw new Error('no extractable text in the selected pages; scanned pages require OCR');
  await writeFile(output, stdout, { flag: 'wx' });
  console.log(`${output} (${Buffer.byteLength(stdout)} bytes)`);
}

async function capture(recipe, { preview }) {
  const recipeUrl = pathToFileURL(resolve(recipe));
  const cwd = dirname(fileURLToPath(recipeUrl));
  const { default: plan } = await import(recipeUrl);
  if (!plan?.source || !Array.isArray(plan.shots) || plan.shots.length === 0) {
    throw new Error('recipe must export a local source path and a non-empty shots array');
  }
  const source = pathToFileURL(resolve(cwd, plan.source)).href;
  const shots = plan.shots.map((shot) => ({ ...shot, output: outputPath(cwd, shot.output, '.png') }));
  const sheet = preview === undefined ? undefined : outputPath(process.cwd(), preview, '.png');
  const outputs = shots.map((shot) => shot.output);
  if (sheet) {
    if (shots.length > 4) throw new Error('--preview supports one to four shots');
    outputs.push(sheet);
  }
  if (new Set(outputs).size !== outputs.length) throw new Error('output paths must be distinct');
  for (const path of outputs) await requireNew(path);

  const require = createRequire(recipeUrl);
  let playwright;
  try {
    playwright = require.resolve('playwright');
  } catch (error) {
    if (error.code !== 'MODULE_NOT_FOUND') throw error;
    throw new Error('Playwright not found; put the recipe in a project with Playwright already installed');
  }
  const { chromium } = await import(pathToFileURL(playwright));
  const browser = await chromium.launch({ channel: plan.channel });
  try {
    for (const { viewport, prepare, screenshot, output } of shots) {
      const context = await browser.newContext({ viewport, deviceScaleFactor: 1, serviceWorkers: 'block' });
      try {
        await context.route(/^https?:/i, (route) => route.abort());
        const page = await context.newPage();
        await page.goto(source);
        await prepare?.(page);
        const png = await page.screenshot({ ...screenshot, path: undefined, type: 'png', animations: 'disabled', fullPage: screenshot?.fullPage ?? false });
        await writeFile(output, png, { flag: 'wx' });
        console.log(output);
      } finally {
        await context.close();
      }
    }
  } finally {
    await browser.close();
  }
  if (sheet) {
    const cli = fileURLToPath(new URL('./pi-media-preview.mjs', import.meta.url));
    const { stdout } = await exec(process.execPath, [cli, '-o', sheet, ...outputs.slice(0, -1)]);
    process.stdout.write(stdout);
  }
}

async function main() {
  const [command, ...args] = process.argv.slice(2);
  if (!command || command === '--help' || command === '-h') return console.log(usage);
  const options = command === 'pdf-text' ? { output: { type: 'string', short: 'o' }, pages: { type: 'string' } }
    : command === 'capture' ? { preview: { type: 'string' } } : null;
  if (!options) throw new Error(usage);
  const { positionals, values } = parseArgs({ args, options, allowPositionals: true });
  if (positionals.length !== 1) throw new Error(usage);
  await (command === 'pdf-text' ? pdfText : capture)(positionals[0], values);
}

try {
  await main();
} catch (error) {
  console.error(`pi-media: ${String(error?.message ?? error).slice(0, 600)}`);
  process.exitCode = 1;
}
