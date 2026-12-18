export function createReport(store, summarize) {
  let cached;
  let ready = false;
  return () => {
    if (!ready) {
      cached = summarize(store.entries());
      ready = true;
    }
    return cached;
  };
}
