export function createCache(now) {
  const entries = new Map();
  return {
    set(key, value, ttlMs) {
      if (!entries.has(key)) entries.set(key, { value, expires: now() + ttlMs });
    },
    get(key) {
      const entry = entries.get(key);
      if (!entry || now() > entry.expires) return undefined;
      return entry.value;
    },
  };
}
