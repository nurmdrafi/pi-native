// Run the main snapshot's resources with the existing provider sign-in.
// The SDK receives the auth path directly. Credentials never enter argv or logs.
import { join } from 'node:path';
import {
  createAgentSessionFromServices, createAgentSessionServices, getAgentDir,
  ModelRuntime, SessionManager,
} from '@earendil-works/pi-coding-agent';

const [agentDir, prompt] = process.argv.slice(2);
if (!agentDir || !prompt) {
  console.error('Usage: node benchmark/pi-main-sdk.mjs MAIN_AGENT_DIR PROMPT');
  process.exit(1);
}
const { builtInExtensions } = await import(new URL('./extensions/index.js',
  import.meta.resolve('@earendil-works/pi-coding-agent')).href);
const runtime = await ModelRuntime.create({
  authPath: join(getAgentDir(), 'auth.json'), modelsPath: join(agentDir, 'models.json'),
  refreshOnCreate: false, allowModelNetwork: false,
});
let session;
try {
  const model = runtime.getModel('openai-codex', 'gpt-6-luna');
  if (!model || !(await runtime.getAuth(model))?.auth.apiKey)
    throw new Error('Approved model or sign-in unavailable');
  const services = await createAgentSessionServices({
    cwd: process.cwd(), agentDir, modelRuntime: runtime,
    resourceLoaderOptions: { extensionFactories: builtInExtensions, packageCommandOutput: 'pipe' },
  });
  ({ session } = await createAgentSessionFromServices({
    services, model, thinkingLevel: 'low', sessionManager: SessionManager.inMemory(),
  }));
  session.subscribe(event => process.stdout.write(JSON.stringify(event) + '\n'));
  await session.bindExtensions({ mode: 'json' });
  await session.prompt(prompt);
} catch {
  console.error('Main snapshot SDK run failed. Check model availability and extension diagnostics.');
  process.exitCode = 1;
} finally {
  session?.dispose();
  await runtime.settleCredentialWrites();
}
