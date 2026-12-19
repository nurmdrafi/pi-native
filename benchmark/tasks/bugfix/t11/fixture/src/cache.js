export function createCache({ ttl, now }) {
  const entries = new Map();
  return {
    set(key, value) { entries.set(key, { value, expires: now() + ttl }); },
    get(key) {
      const entry = entries.get(key);
      if (!entry || now() > entry.expires) return undefined;
      return entry.value;
    },
    has(key) { return this.get(key) !== undefined; },
    delete(key) { return entries.delete(key); },
  };
}
