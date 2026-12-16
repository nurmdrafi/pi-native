export function localUrl(value) {
  if (typeof value !== 'string' || !value) throw new Error('Provide a running local HTTP(S) app URL.');
  const url = new URL(value);
  if (!['http:', 'https:'].includes(url.protocol) || !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) ||
    url.username || url.password || url.search || url.hash) throw new Error('Use a loopback HTTP(S) URL without credentials, query, or fragment.');
  return url;
}

export function validateStory(value) {
  const pathname = value?.pathname;
  if (!/^\/(?!\/)[^?#\r\n\\]{0,500}$/.test(pathname ?? '') ||
    !Array.isArray(value.selectors) || !value.selectors.length || value.selectors.length > 30 ||
    value.selectors.some((step) => typeof step !== 'string' || !step || step.length > 350) ||
    typeof value.expect !== 'string' || !value.expect.trim() || value.expect.length > 160) {
    throw new Error('A recording needs a local path, up to 30 click selectors, and expected visible text.');
  }
  return { pathname, selectors: value.selectors, expect: value.expect };
}

export function playwrightDraft(recording) {
  const { pathname, selectors, expect } = validateStory(recording);
  return [
    "import { expect, test } from '@playwright/test';", '',
    "test('recorded browser flow', async ({ page }) => {",
    '  await page.goto(' + JSON.stringify(pathname) + ');',
    ...selectors.map((step) => '  await page.locator(' + JSON.stringify(step) + ').click();'),
    '  await expect(page.getByText(' + JSON.stringify(expect) + ', { exact: true })).toBeVisible();',
    '});', '',
  ].join('\n');
}

