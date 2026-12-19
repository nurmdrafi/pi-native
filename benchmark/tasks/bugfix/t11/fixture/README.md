# Expiring cache

createCache({ ttl, now }) creates a cache using the injected millisecond clock.
ttl must be a nonnegative finite number, otherwise creation throws RangeError.
set(key, value) replaces any previous entry and starts its TTL at the current
clock time. get(key) returns the stored value until now() reaches the expiry
time, at which point it returns undefined and removes the entry. has(key)
reports whether an unexpired entry exists, including entries whose value is
undefined. delete(key) returns whether an unexpired entry was removed. A zero
TTL expires immediately. Do not use timers or change the supplied clock.
