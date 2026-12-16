import { readFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';

const usage = 'Usage: node scripts/pi-exec.mjs [--output-schema schema.json] [--timeout-ms 120000] -- "prompt"';

export async function runToFinal(client, prompt, timeout) {
  let last;
  let unsubscribe;
  let timer;
  try {
    const settled = new Promise((resolve) => {
      unsubscribe = client.onEvent((event) => {
        if (event.type === 'message_end' && event.message?.role === 'assistant') last = event.message;
        if (event.type === 'agent_settled') resolve(event);
      });
    });
    const run = client.prompt(prompt).then((disposition) => {
      if (disposition !== 'started') throw new Error(`Prompt disposition was ${disposition}.`);
      return settled;
    });
    const expired = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('Run exceeded its timeout.')), timeout);
    });
    const result = await Promise.race([run, expired]);
    const output = last?.content.filter((part) => part.type === 'text').map((part) => part.text).join('\n').trim();
    if (result.aborted || !output || last.stopReason !== 'stop') throw new Error('Run ended without a complete final response.');
    return output;
  } finally {
    clearTimeout(timer);
    unsubscribe?.();
  }
}

async function main() {
  let options, prompt, timeout, schema, validator;
  try {
    const parsed = parseArgs({ allowPositionals: true, options: {
      'output-schema': { type: 'string' },
      'timeout-ms': { type: 'string' },
      help: { type: 'boolean' },
    } });
    options = parsed.values;
    if (options.help) { console.log(usage); return 0; }
    [prompt] = parsed.positionals;
    timeout = Number(options['timeout-ms'] ?? '120000');
    if (parsed.positionals.length !== 1 || !prompt.trim() || !Number.isSafeInteger(timeout) || timeout < 1 || timeout > 2_147_483_647) {
      throw new Error('Expected one nonempty prompt and a positive integer timeout.');
    }
    if (options['output-schema']) {
      schema = (await readFile(options['output-schema'], 'utf8')).trim();
      if (Buffer.byteLength(schema) > 8_000) throw new Error('Output schema exceeds 8 KB.');
      const document = JSON.parse(schema);
      if (typeof document !== 'boolean' && (typeof document !== 'object' || document === null || Array.isArray(document))) {
        throw new Error('Invalid output schema: expected an object or boolean.');
      }
      const dialect = document?.$schema;
      const draft7 = typeof dialect === 'string' && /^https?:\/\/json-schema\.org\/draft-07\/schema#?$/.test(dialect);
      if (dialect !== undefined && !draft7 &&
        !(typeof dialect === 'string' && /^https?:\/\/json-schema\.org\/draft\/2020-12\/schema#?$/.test(dialect))) {
        throw new Error('Unsupported output schema dialect. Use draft-07 or 2020-12.');
      }
      const draft = draft7 ? '7' : '2020-12';
      const { default: MetaValidator } = draft7 ? await import('ajv') : await import('ajv/dist/2020.js');
      const meta = new MetaValidator({ validateFormats: false });
      const metaUri = draft7 ? 'http://json-schema.org/draft-07/schema#' : 'https://json-schema.org/draft/2020-12/schema';
      if (!meta.validate(metaUri, document)) {
        throw new Error(`Invalid output schema: ${meta.errorsText()}`);
      }
      const { compile } = await import('@earendil-works/pi-schema');
      validator = compile(document, { draft });
    }
  } catch (error) {
    console.error(`pi-exec: ${error.message}\n${usage}`);
    return 2;
  }

  let client;
  try {
    const { RpcClient } = await import('@earendil-works/pi-coding-agent');
    client = new RpcClient({
      cliPath: fileURLToPath(new URL('./cli.js', import.meta.resolve('@earendil-works/pi-coding-agent'))),
      args: ['--no-session'],
    });
    await client.start();
    const input = schema ? `Return only a JSON value conforming to this schema.\n${schema}\n\n${prompt}` : prompt;
    const output = await runToFinal(client, input, timeout);
    if (!validator) { console.log(output); return 0; }
    try {
      const value = JSON.parse(output);
      if (!validator.check(value)) throw new Error('Final JSON fails schema validation.');
      console.log(JSON.stringify(value));
      return 0;
    } catch (error) {
      console.error(`pi-exec: invalid final output (${error instanceof SyntaxError ? 'expected JSON' : error.message})`);
      return 3;
    }
  } catch (error) {
    console.error(`pi-exec: ${error.message}`);
    return 1;
  } finally {
    await client?.stop();
  }
}

if (import.meta.main) process.exitCode = await main();
