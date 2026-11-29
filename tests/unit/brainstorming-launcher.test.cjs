const assert = require('node:assert/strict');
const { test } = require('node:test');
const { browserLauncherForPlatform } = require('../../skills/brainstorming/scripts/server.cjs');

test('a custom browser launcher is one executable and receives the URL as one argument', () => {
  const executable = './Browser Launcher';
  const url = 'http://localhost:8080/?key=fixture';
  assert.deepEqual(browserLauncherForPlatform(url, {
    platform: 'darwin',
    env: { BRAINSTORM_OPEN_CMD: executable },
  }), { bin: executable, args: [url] });
});
