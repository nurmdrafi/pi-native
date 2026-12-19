# Bounded mapping

mapConcurrent(items, limit, mapper) returns a promise for results in input
order. Call mapper(item, index) at most limit times concurrently. limit must
be a positive integer or the promise rejects with RangeError, even for empty
input. If a mapper throws or rejects, reject the returned promise and do not
start further items after observing the failure. Already running calls may
finish. The input array must remain unchanged.
