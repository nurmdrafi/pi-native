export function createStore() {
  const values = new Map();
  return {
    set(key, value) { values.set(key, value); },
    delete(key) { return values.delete(key); },
    entries() { return [...values.entries()]; },
  };
}
