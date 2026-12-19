export async function collectPages(fetchPage, { signal, maxPages = 100 } = {}) {
  const page = await fetchPage(undefined, { signal });
  return page.items;
}
