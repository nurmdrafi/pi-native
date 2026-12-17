const CHECKS = new Set(['count', 'visible', 'enabled', 'box', 'centerHit', 'textIncludes']);
const printable = (value, max) => typeof value === 'string' && value.length <= max
  && value.trim() !== '' && !/[\x00-\x1f\x7f]/.test(value);

export function parseProbes(value) {
  if (!Array.isArray(value) || value.length < 1 || value.length > 6) return;
  const checks = [];
  for (const check of value) {
    if (!check || typeof check !== 'object' || Array.isArray(check)) return;
    const { selector, kind, text } = check;
    if (!CHECKS.has(kind) || !printable(selector, 160)) return;
    const needsText = kind === 'textIncludes';
    if (needsText ? !printable(text, 120) : text !== undefined) return;
    if (Object.keys(check).some((k) => k !== 'selector' && k !== 'kind' && !(k === 'text' && needsText))) return;
    checks.push(needsText ? { selector, kind, text } : { selector, kind });
  }
  return checks;
}

// Serialized into Chrome. No caller-provided JavaScript, page mutations, or
// page text in the result. Null means absent (or an inconclusive text check).
export function probePage(checks) {
  const round = (number) => Math.round(number * 10) / 10;
  return checks.map(({ selector, kind, text }) => {
    try {
      if (kind === 'count') return document.querySelectorAll(selector).length;
      const element = document.querySelector(selector);
      if (!element) return null;
      if (kind === 'enabled') return !element.matches(':disabled') && !element.closest('[aria-disabled="true"]');
      if (kind === 'textIncludes') {
        const content = element.textContent ?? '';
        if (content.slice(0, 4096).includes(text)) return true;
        return content.length <= 4096 ? false : null;
      }
      const rect = element.getBoundingClientRect();
      if (kind === 'box') return [rect.x, rect.y, rect.width, rect.height].map(round);
      if (kind === 'centerHit') {
        if (rect.width <= 0 || rect.height <= 0) return 'no-box';
        const x = rect.x + rect.width / 2;
        const y = rect.y + rect.height / 2;
        if (x < 0 || y < 0 || x >= document.documentElement.clientWidth || y >= document.documentElement.clientHeight) return 'offscreen';
        const hit = document.elementFromPoint(x, y);
        return hit && element.contains(hit) ? 'target' : 'blocked';
      }
      const style = getComputedStyle(element);
      return rect.width > 0 && rect.height > 0 && style.visibility === 'visible' && Number(style.opacity) > 0;
    } catch {
      return { error: 'unavailable-or-invalid-selector' };
    }
  });
}
