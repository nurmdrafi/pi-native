// Opt-in model pilot. Called only by the isolated Chrome fixture runner.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { randomUUID } from 'node:crypto';

const provider = 'openai-codex';
const modelId = 'gpt-6-luna';
const perArm = 5;
const fixturePrompt = 'On the fixture tab, click the "Update preferences" button. Verify that "Preferences updated" is visible before reporting success.';
const tokenKeys = ['input', 'output', 'cacheRead', 'cacheWrite', 'totalTokens'];

export function confirmsPreferenceUpdate(tool, query, output) {
  // A raw snapshot can prove the same exact confirmation as compact lookup.
  // Do not count a description or an unrelated sentence containing the words.
  if (tool === 'take_snapshot') return /^\s*uid=\d+_\d+\s+(?:(?:StaticText|status)\s+)?"Preferences updated"(?:[ \t]|$)/m.test(output);
  if (query !== 'Preferences updated') return false;
  if (tool === '__wait__') return output === 'Visible text found.';
  if (tool === 'wait_for') return output.startsWith('Element matching one of');
  if (tool === '__find__') return /^uid=\d+_\d+\s+(?:[A-Za-z][\w-]*\s+)?"Preferences updated"(?:\s|$)/m.test(output);
  return false;
}

export async function runBrowserModelAB({ sdkPath, exec, origin, compactOnly = false }) {
  const { ModelRuntime, getAgentDir } = await import(pathToFileURL(sdkPath).href);
  const root = getAgentDir();
  const runtime = await ModelRuntime.create({
    authPath: join(root, 'auth.json'), modelsPath: join(root, 'models.json'), allowModelNetwork: false,
  });
  const model = (await runtime.getAvailable(provider)).find((item) => item.id === modelId);
  assert.ok(model, 'The approved GPT Luna model is not available; no fallback requested.');

  const arms = [
    ['raw', 'take_snapshot (no args); click (uid); wait_for (text: one string).'],
    ['compact', '__find__ (text: label); __region__ (role: form, optional name); click (uid); __wait__ (text: one string).'],
  ];
  const selectedArms = compactOnly ? arms.slice(1) : arms;
  const results = [];
  for (const [arm, guide] of selectedArms) {
    const start = performance.now();
    const allowed = new Set(arm === 'raw' ? ['take_snapshot', 'click', 'wait_for'] : ['__find__', '__region__', 'click', '__wait__']);
    const tools = [{
      name: 'browser', description: 'Operate on the one synthetic fixture tab. Available actions: ' + guide,
      parameters: { type: 'object', properties: {
        tool: { type: 'string', enum: [...allowed] },
        text: { type: 'string' }, uid: { type: 'string' }, role: { type: 'string' }, name: { type: 'string' },
      }, required: ['tool'], additionalProperties: false },
    }];
    const opened = await exec('new_page', { url: origin });
    const pageId = Number(opened.content[0].text.match(/"ownedPage":(\d+)/)?.[1]);
    assert.ok(Number.isSafeInteger(pageId), 'Fixture tab not established');
    const messages = [{ role: 'user', content: fixturePrompt, timestamp: Date.now() }];
    const stats = { arm, requests: 0, models: [], calls: [], bytes: 0, errors: 0, tokens: Object.fromEntries(tokenKeys.map((k) => [k, 0])) };
    const sessionId = randomUUID();
    let verifiedByModel = false;
    try {
      for (let turn = 0; turn < perArm; turn++) {
        stats.requests++;
        const reply = await runtime.completeSimple(model, {
          systemPrompt: 'You are testing a synthetic browser fixture. Use the declared browser tool. Do not guess whether the expected text appeared. Report a concise result.',
          messages, tools,
        }, { reasoning: 'medium', maxTokens: 1600, maxRetries: 0, transport: 'sse', sessionId, signal: AbortSignal.timeout(90_000) });
        if (!stats.models.includes(reply.model)) stats.models.push(reply.model);
        for (const key of tokenKeys) stats.tokens[key] += reply.usage?.[key] ?? 0;
        stats.stop = reply.stopReason;
        if (reply.stopReason === 'error' || reply.stopReason === 'aborted') {
          const error = reply.errorMessage ?? '';
          stats.providerError = /unauthoriz|\b401\b/i.test(error) ? 'authentication'
            : /rate.limit|\b429\b/i.test(error) ? 'rate limit'
              : /not supported|not found|\b403\b/i.test(error) ? 'model unavailable or access denied'
                : 'provider request failed';
          break;
        }
        assert.equal(reply.model, modelId, 'Provider returned a different model');
        messages.push(reply);
        const calls = reply.content.filter((part) => part.type === 'toolCall');
        if (!calls.length) break;
        for (const call of calls.slice(0, 8)) {
          const { tool, text, uid, role, name } = call.arguments ?? {};
          let content, isError = false;
          try {
            if (call.name !== 'browser' || !allowed.has(tool)) throw new Error('Tool not available in this arm.');
            stats.calls.push(tool);
            if (tool === 'click' && (typeof uid !== 'string' || !/^\d+_\d+$/.test(uid))) throw new Error('Use a fresh fixture element uid.');
            const args = tool === 'click' ? { uid } : tool === 'take_snapshot' ? {}
              : tool === 'wait_for' ? { text: [text], visible: true, timeout: 3000 }
                : tool === '__region__' ? { role, ...(name ? { name } : {}) }
                  : { text };
            const result = await exec(tool, { pageId, ...args });
            content = result.content;
            if (confirmsPreferenceUpdate(tool, text, content[0]?.text ?? '')) verifiedByModel = true;
          } catch {
            isError = true;
            stats.errors++;
            content = [{ type: 'text', text: 'The fixture call failed. Check the action and arguments before retrying.' }];
          }
          stats.bytes += content.reduce((bytes, part) => bytes + Buffer.byteLength(part.text ?? ''), 0);
          messages.push({ role: 'toolResult', toolCallId: call.id, toolName: call.name, content, isError, timestamp: Date.now() });
        }
        if (calls.length > 8) break;
      }
      const receipt = await exec('__probe__', { pageId, checks: [
        { selector: '#preference-result', kind: 'textIncludes', text: 'Preferences updated' },
      ] });
      stats.stateChanged = /\[true\]/.test(receipt.content[0].text);
      stats.verifiedByModel = verifiedByModel;
      stats.success = stats.stateChanged && verifiedByModel && stats.stop === 'stop';
    } finally {
      await exec('close_page', { pageId });
    }
    stats.ms = Math.round(performance.now() - start);
    results.push(stats);
    if (stats.providerError) break;
  }
  return { model: modelId, thinking: 'medium', requestLimit: perArm * selectedArms.length, results };
}
