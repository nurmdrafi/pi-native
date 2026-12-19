# Cursor pagination

Records have unique string IDs. Return { items, next } in ascending ID order,
without mutating the input. after is an exclusive ID cursor, or undefined for
the first page. next is the last returned ID if more records remain, otherwise
null. limit must be a positive integer or a RangeError is thrown. A cursor
need not exist in the input.
