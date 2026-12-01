# Puppeteer snippets: PDF and network interception

Library snippets, not a driving route: live Chrome work goes through the `browser` tool (chrome-devtools-mcp) and e2e through `playwright-tester`.
Kept from the retired `puppeteer` skill because neither route covers HTML→PDF parity or request mocking.
`page` is an isolated Puppeteer page. Use the project's existing dependency; ask before installing Puppeteer.

### Screenshot & PDF

```javascript
await page.screenshot({ path: 'screenshot.png', fullPage: true });
await page.pdf({ path: 'page.pdf', format: 'A4', printBackground: true });
```

A PDF that must *match a reference render* is a different job from a PDF that
merely exists — go to [Print parity](#print-parity-html--pdf) below before
shipping one.

### Print parity (HTML → PDF)

Chrome is the only engine that lays out the document you author and the PDF you
print with the same code, so parity work is about pinning the inputs it leaves
loose: load the page, await `document.fonts.ready`, then `page.pdf()`.

Each invariant below silently changes the output; none of them errors:

- **An unloaded webfont is a different document.** `waitUntil: 'load'` does not
  cover `@font-face`; printing mid-load falls back to the system family and
every glyph width shifts. Await `document.fonts.ready` before `page.pdf()`.
- **Webfonts are cross-origin when the document came from `setContent`.** That
  document has an opaque origin, so `@font-face` fetches need an
  `Access-Control-Allow-Origin` header. Without it Chrome logs a font error and
  prints the fallback — the asset server has to answer CORS, not the page.
- **The UA sheet sizes tables at `1em` of `medium` (16px), not the document
  size.** A table inside `body{font-size:10px}` still prints at 16px: cells look
  oversized and rows inflate. Add `table { font-size: inherit }` when porting
  another engine's stylesheet.
- **A floated row contributes no height.** Children of `float:left/right`
  collapse the parent, so the next block starts inside the float. Clear it
  (`<div style="clear: both"></div>`) instead of trusting float handling.
- **Auto table layout shrinks columns around empty cells.** One null value
  narrows that column in every row; `table-layout: fixed` plus header widths
  keeps siblings at their share regardless of content.
- **`printBackground` + `print-color-adjust: exact`** keep header fills and
  borders; without both, colored cells print white.
- **px → pt is exactly 0.75** (96px = 1in = 72pt), so a px stylesheet ports
  without unit conversion; `page.pdf({ margin })` takes its own units (mm).
- **A stray page means the first block overflowed.** Negative margins, a
  background on `body`, or an un-cleared float push the layout down; fix the
  cause rather than shrinking `line-height` until it fits.
- **Page size has one source.** `preferCSSPageSize: false` keeps `format` +
  `margin` authoritative, so a template `@page` rule cannot resize the sheet.

For migration parity, the reference is the final PDF from the original generator,
not the HTML preview. Compare the same sanitized input snapshot, selected records,
assets, locale and time. Before adjusting CSS, check each printed value against
its expected record and section. Include repeated records with different answers
and intentional blanks: an unavailable source is not evidence for a blank or a
fallback value. Report a binding mismatch separately from a positioning mismatch.

Inspect both **assembled PDFs**, including appended pages:

```bash
pdfinfo out.pdf | grep Pages      # page count
pdffonts out.pdf                  # embedded family: a system name means failure
pdftohtml -xml -stdout out.pdf    # per-string top/left/width for a diff
pdftocairo -svg out.pdf out.svg   # border weights/colors as vector data
```

Check page dimensions, count and order before comparing text bounds and embedded
fonts. Rasterize both PDFs with the same rasterizer and resolution; overlay each
page to catch shifted seals, clipped captions, missing glyphs and distorted
attachment images. Neither matching text nor matching geometry proves data
identity. Trace extra or missing pages to selection, assembly or pagination
before changing margins. Record the fixture, render settings and result per
format; no paired reference means unverified, even if a sibling format passes.

### Network Interception

```javascript
await page.setRequestInterception(true);
page.on('request', request => {
    if (request.resourceType() === 'image') request.abort();
    else request.continue();
});

// Mock API
page.on('request', request => {
    if (request.url().includes('/api/data')) {
        request.respond({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({ items: [] }),
        });
    } else request.continue();
});
```
