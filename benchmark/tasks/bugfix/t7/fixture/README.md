# TTL cache

The clock is supplied in milliseconds. A set replaces the value and its
deadline with now() + ttlMs. Values expire when now() reaches the deadline.
Missing and expired entries return undefined. A zero TTL expires immediately.
