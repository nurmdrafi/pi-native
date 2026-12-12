// Generates skills/browser-tools/references/tools.md from chrome-devtools-mcp's
// tools/list — handshake only, no Chrome connection. Regenerate after an
// upgrade of the package:
//   node extensions/chrome-devtools-mcp/gen-tool-catalog.mjs
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const extDir = import.meta.dirname;
const MCP_BIN = process.env.MCP_BIN
  || path.join(extDir, 'node_modules/chrome-devtools-mcp/out/Default/gen/src/bin/chrome-devtools-mcp.js');
const OUT = path.join(extDir, '../../skills/browser-tools/references/tools.md');
const REGEN = 'node extensions/chrome-devtools-mcp/gen-tool-catalog.mjs';

/** Output kinds the server's own descriptions do not state. */
const OUTPUT_KIND = {
  take_screenshot: 'both (text + image; the `browser` tool writes the image under $TMPDIR, view it with `piread`)',
};
/** Reach for these only when the dedicated tools cannot do the job. */
const READ_ONLY_UNLESS_NEEDED = new Set(['evaluate_script', 'get_network_request']);
const CATEGORY_ORDER = ['navigation', 'debugging', 'input', 'network', 'performance', 'emulation', 'memory'];

/** Same handshake as probe-mcp.mjs: initialize, then tools/list. */
function listTools() {
  return new Promise((resolve, reject) => {
    const proc = spawn('node', [MCP_BIN, '--autoConnect', '--channel=stable'], { cwd: extDir, stdio: ['pipe', 'pipe', 'pipe'] });
    const pending = new Map();
    let buf = '';
    let errBuf = '';
    let id = 0;
    // The server's banner (update notice, privacy notice) is shown only on failure.
    proc.stderr.on('data', (d) => { errBuf += d; });
    const send = (method, params) => new Promise((res, rej) => {
      const mid = ++id;
      pending.set(mid, { res, rej });
      proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: mid, method, params }) + '\n');
    });
    proc.stdout.on('data', (d) => {
      buf += d;
      let nl;
      while ((nl = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (!line) continue;
        try {
          const msg = JSON.parse(line);
          if (msg.id != null && pending.has(msg.id)) { pending.get(msg.id).res(msg); pending.delete(msg.id); }
        } catch {}
      }
    });
    proc.on('error', reject);
    proc.on('exit', (code) => {
      const err = new Error(`chrome-devtools-mcp exited (code ${code}) before replying${errBuf ? `\n${errBuf}` : ''}`);
      for (const p of pending.values()) p.rej(err);
      pending.clear();
    });
    (async () => {
      try {
        const init = await send('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'gen-tool-catalog', version: '1.0.0' } });
        proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
        const listed = await send('tools/list', {});
        resolve({ version: init.result?.serverInfo?.version ?? 'unknown', tools: listed.result?.tools ?? [] });
      } catch (e) {
        reject(errBuf ? new Error(`${e.message}\n${errBuf}`) : e);
      } finally {
        proc.kill('SIGTERM');
      }
    })();
  });
}

/** First sentence of the description; the server omits the period on some. */
function firstSentence(desc) {
  const flat = desc.replace(/\s+/g, ' ').trim();
  const sentence = /^.*?[.!?](?=\s|$)/s.exec(flat)?.[0] ?? flat;
  return /[.!?]$/.test(sentence) ? sentence : `${sentence}.`;
}

function paramType(schema) {
  if (schema.enum) return schema.enum.join('|');
  if (schema.type === 'array') return `${schema.items?.type ?? 'any'}[]`;
  return schema.type ?? (schema.anyOf ? schema.anyOf.map((s) => s.type).join('|') : 'any');
}

function section(tool) {
  const schema = tool.inputSchema ?? {};
  const required = new Set(schema.required ?? []);
  const guardedTextExport = tool.name === 'take_snapshot' || tool.name === 'evaluate_script';
  const props = Object.entries(schema.properties ?? {}).filter(([name]) => !guardedTextExport || name !== 'filePath');
  const params = props.length === 0
    ? 'none'
    : props.map(([name, p]) => `\`${name}\` ${paramType(p)}${required.has(name) ? ' (required)' : ''}`).join(', ');
  let output = OUTPUT_KIND[tool.name] ?? 'text';
  if (READ_ONLY_UNLESS_NEEDED.has(tool.name)) output += '. Use read-only unless the task needs it';
  else if (tool.annotations?.readOnlyHint) output += '. Read-only';
  return `### ${tool.name}\n${firstSentence(tool.description)}\nParams: ${params}. Output: ${output}.\n`;
}

const { version, tools } = await listTools();
if (tools.length === 0) throw new Error('chrome-devtools-mcp listed no tools');

const byCategory = new Map();
for (const t of tools) {
  const c = t.annotations?.category ?? 'other';
  if (!byCategory.has(c)) byCategory.set(c, []);
  byCategory.get(c).push(t);
}
const rank = (c) => CATEGORY_ORDER.indexOf(c) + 1 || CATEGORY_ORDER.length + 1;
const categories = [...byCategory.keys()].sort((a, b) => rank(a) - rank(b));

const header = `# chrome-devtools-mcp tool catalog (chrome-devtools-mcp ${version})

Generated from \`tools/list\` by \`${REGEN}\`; regenerate after an upgrade, do not edit by hand.

Call through the \`browser\` tool: \`tool\` is the name below, \`args\` its parameters. \`browser\` with \`tool: "__list__"\` returns the raw list. Every tool except \`list_pages\` and \`new_page\` takes \`pageId\`: the numeric id from \`list_pages\` (its reply adds \`owned: [ids]\`) or \`ownedPage\` in a \`navigate_page\`/\`new_page\` reply. \`navigate_page\` without \`pageId\` opens a new tab and navigates it. \`navigate_page\` and \`close_page\` on a tab the bridge did not open are refused (\`not-owned\`) unless \`args.takeover\` is true and the user asked for that tab. URL secrets are redacted before the 40-line / 2 KB cap and before any full text spill under $TMPDIR. The browser wrapper refuses \`filePath\` for \`take_snapshot\` and \`evaluate_script\` to keep their output on that path. Other file parameters (\`filePath\`, \`outputDirPath\`) must point inside the OS temp directory; those explicit exports are not redacted by the wrapper.`;

const body = categories.map((c) => {
  const sorted = byCategory.get(c).sort((a, b) => a.name.localeCompare(b.name));
  return `## ${c[0].toUpperCase()}${c.slice(1)}\n\n${sorted.map(section).join('\n')}`;
});

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, `${header}\n\n${body.join('\n')}`);
console.log(`wrote ${path.relative(process.cwd(), OUT)}: ${tools.length} tools, chrome-devtools-mcp ${version}`);
