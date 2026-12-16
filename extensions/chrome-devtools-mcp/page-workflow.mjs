// Serialized into a browser-page function. Keep dependencies inside the function.
export async function pageWorkflow(request) {
  if (location.origin !== request.origin) return { error: "Page origin changed." };
  const key = Symbol.for("pi-native.browser-workflow");
  const state = window[key] ??= { steps: [], styles: new Map() };
  const main = document.documentElement;
  const viewFrame = () => [innerWidth, innerHeight, window.scrollX ?? 0, window.scrollY ?? 0,
    window.devicePixelRatio ?? 1, window.visualViewport?.offsetLeft ?? 0,
    window.visualViewport?.offsetTop ?? 0, window.visualViewport?.scale ?? 1];

  function selector(element) {
    const path = [];
    for (let node = element; node && node !== main; node = node.parentElement) {
      const testId = node.getAttribute("data-testid");
      if (testId && testId.length <= 100) {
        const anchor = '[data-testid="' + CSS.escape(testId) + '"]';
        if (document.querySelectorAll(anchor).length === 1) return [anchor, ...path].join(" > ");
      }
      if (node.id && node.id.length <= 100 && document.querySelectorAll("#" + CSS.escape(node.id)).length === 1) {
        return ["#" + CSS.escape(node.id), ...path].join(" > ");
      }
      const siblings = [...(node.parentElement?.children ?? [])].filter((item) => item.localName === node.localName);
      path.unshift(CSS.escape(node.localName) + ":nth-of-type(" + (siblings.indexOf(node) + 1) + ")");
    }
    return ["html", ...path].join(" > ");
  }

  if (request.action === "pick") {
    state.pick?.abort();
    const pick = new AbortController();
    state.pick = pick;
    const { signal } = pick;
    const originalCursor = main.style.cursor;
    main.style.cursor = "crosshair";
    signal.addEventListener("abort", () => { main.style.cursor = originalCursor; }, { once: true });
    const timer = setTimeout(() => pick.abort(), 30_000);
    signal.addEventListener("abort", () => clearTimeout(timer), { once: true });
    window.addEventListener("keydown", (event) => { if (event.key === "Escape") pick.abort(); }, { capture: true, signal });
    let start;
    const suppress = (event) => {
      event.preventDefault();
      event.stopImmediatePropagation();
    };
    window.addEventListener("pointerdown", (event) => {
      if (event.button !== 0 || !event.isTrusted) return;
      start = [event.clientX, event.clientY];
      suppress(event);
    }, { capture: true, signal });
    window.addEventListener("pointerup", (event) => {
      if (!start || !event.isTrusted || !(event.target instanceof Element)) return;
      const [x, y] = start;
      const width = Math.abs(event.clientX - x);
      const height = Math.abs(event.clientY - y);
      state.rect = width > 6 && height > 6 ? [Math.min(x, event.clientX), Math.min(y, event.clientY), width, height] : null;
      state.regionFrame = state.rect ? viewFrame() : undefined;
      state.pickRevision = (state.pickRevision ?? 0) + 1;
      state.element = event.target;
      suppress(event);
      // Consume the compatibility click, then release only this picker.
      // A replacement pick may already have taken over by the time this runs.
      const afterClick = setTimeout(() => pick.abort(), 100);
      signal.addEventListener("abort", () => clearTimeout(afterClick), { once: true });
    }, { capture: true, signal });
    window.addEventListener("click", suppress, { capture: true, signal });
    return { ready: true };
  }

  if (request.action === "selection") {
    const selection = window.getSelection();
    const source = selection?.anchorNode?.parentElement;
    if (!source || source.closest("input, textarea, [contenteditable]")) return { error: "Select ordinary page text first." };
    const text = selection.toString().trim().slice(0, 280);
    return text ? { text, selector: selector(source).slice(0, 350), viewport: [innerWidth, innerHeight] }
      : { error: "Select text on the page first." };
  }

  if (request.action === "target") {
    const node = state.element;
    if (!node?.isConnected) return { error: "Pick an element first." };
    const frame = viewFrame();
    if (state.regionFrame?.some((value, index) => value !== frame[index])) {
      return { error: "The viewport moved. Pick the region again." };
    }
    const rect = node.getBoundingClientRect();
    const style = getComputedStyle(node);
    return {
      selector: selector(node).slice(0, 350),
      tag: node.localName,
      role: node.getAttribute("role")?.slice(0, 60),
      viewport: [innerWidth, innerHeight],
      frame,
      documentEpoch: performance.timeOrigin,
      pickRevision: state.pickRevision,
      rect: (state.rect ?? [rect.x, rect.y, rect.width, rect.height]).map(Math.round),
      region: Boolean(state.rect),
      style: Object.fromEntries(["color", "background-color", "font-size", "padding", "margin", "gap"].map((property) => [property, style.getPropertyValue(property)])),
    };
  }

  if (request.action === "style" || request.action === "undo") {
    const node = state.element;
    if (!(node instanceof HTMLElement) && !(node instanceof SVGElement)) return { error: "Pick a styleable element first." };
    const previous = state.styles.get(node) ?? new Map();
    if (request.action === "undo") {
      for (const [property, [value, priority]] of previous) node.style.setProperty(property, value, priority);
      state.styles.delete(node);
      return { restored: previous.size };
    }
    const { property, value } = request;
    const allowed = ["color", "background-color", "font-size", "font-weight", "line-height", "letter-spacing",
      "gap", "padding", "margin", "border-radius", "max-width", "width", "height"];
    if (!allowed.includes(property) || !/^[\w\s#.,%()+-]{1,80}$/.test(value) ||
        /(?:url|var|attr|env)\s*\(/i.test(value) || !CSS.supports(property, value)) return { error: "Unsupported style value." };
    if (!previous.has(property)) previous.set(property, [node.style.getPropertyValue(property), node.style.getPropertyPriority(property)]);
    state.styles.set(node, previous);
    node.style.setProperty(property, value);
    return { selector: selector(node).slice(0, 350), property, value };
  }

  if (request.action === "record") {
    state.record?.abort();
    state.steps = [];
    state.record = new AbortController();
    const { signal } = state.record;
    const timer = setTimeout(() => state.record.abort(), 120_000);
    signal.addEventListener("abort", () => clearTimeout(timer), { once: true });
    window.addEventListener("click", (event) => {
      if (!event.isTrusted || event.defaultPrevented || state.steps.length >= 30 || !(event.target instanceof Element)) return;
      const item = event.target.closest("button, a, input, select, textarea, [role], [data-testid]") ?? event.target;
      // Keep clicks only. Passwords, typed text, form values and query strings
      // never enter the recording. This recorder is for one document.
      const target = selector(item);
      if (target.length <= 350) state.steps.push(target);
    }, { capture: true, signal });
    return { recording: true };
  }

  if (request.action === "stop") {
    if (!state.record) return { error: "No recording in this document." };
    state.record.abort();
    const selectors = state.steps.slice(0, 30);
    delete state.record;
    return { selectors, pathname: location.pathname };
  }
  return { error: "Unknown workflow action." };
}
