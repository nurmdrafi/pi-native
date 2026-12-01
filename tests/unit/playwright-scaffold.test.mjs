import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';

test('isolated scaffold does not require branded Chrome', async () => {
  // The harness does not install Playwright; defineConfig passes this object through.
  const hook = registerHooks({
    resolve(specifier, context, nextResolve) {
      if (specifier === '@playwright/test') {
        return {
          url: 'data:text/javascript,export const defineConfig = config => config',
          shortCircuit: true,
        };
      }
      return nextResolve(specifier, context);
    },
  });
  try {
    const { default: config } = await import('../../skills/playwright-tester/assets/playwright.config.ts');
    assert.equal(config.use.channel, undefined);
  } finally {
    hook.deregister();
  }
});
