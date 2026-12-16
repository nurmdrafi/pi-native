export function localUrl(value) {
  if (typeof value !== 'string' || !value) throw new Error('Provide a running local HTTP(S) app URL.');
  const url = new URL(value);
  if (!['http:', 'https:'].includes(url.protocol) || !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) ||
    url.username || url.password || url.search || url.hash) throw new Error('Use a loopback HTTP(S) URL without credentials, query, or fragment.');
  return url;
}

const keys = new Set(['Escape','Enter','Space','Tab','Shift+Tab','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Home','End']);
const selector = (value) => typeof value === 'string' && Boolean(value.trim()) &&
  value.length <= 350 && !/[\r\n]/.test(value);

export function validateStory(value) {
  const pathname = value?.pathname;
  const keyboard = value?.keyboard === undefined ? [] : value.keyboard;
  const expectedFocus = value?.expectedFocus;
  if (typeof pathname !== 'string' || !/^\/(?!\/)[^?#\r\n\\]{0,500}$/.test(pathname) ||
    !Array.isArray(value.selectors) || !Array.isArray(keyboard) ||
    value.selectors.length + keyboard.length < 1 || value.selectors.length + keyboard.length > 30 ||
    !value.selectors.every(selector) || !keyboard.every((key) => keys.has(key)) ||
    expectedFocus !== undefined && !selector(expectedFocus) ||
    typeof value.expect !== 'string' || !value.expect.trim() || value.expect.length > 160) {
    throw new Error('A recording needs a local path, up to 30 click or named keyboard steps, and expected visible text.');
  }
  return { pathname, selectors: value.selectors, expect: value.expect,
    ...(keyboard.length ? { keyboard } : {}),
    ...(expectedFocus !== undefined ? { expectedFocus } : {}),
  };
}

export function playwrightDraft(recording) {
  const { pathname, selectors, expect, keyboard = [], expectedFocus } = validateStory(recording);
  return [
    "import { expect, test } from '@playwright/test';", '',
    "test('recorded browser flow', async ({ page }) => {",
    '  await page.goto(' + JSON.stringify(pathname) + ');',
    ...selectors.map((step) => '  await page.locator(' + JSON.stringify(step) + ').click();'),
    ...keyboard.map((key) => '  await page.keyboard.press(' + JSON.stringify(key) + ');'),
    '  await expect(page.getByText(' + JSON.stringify(expect) + ', { exact: true })).toBeVisible();',
    ...(expectedFocus ? ['  await expect(page.locator(' + JSON.stringify(expectedFocus) + ')).toBeFocused();'] : []),
    '});', '',
  ].join('\n');
}
