# Page collection

collectPages(fetchPage, { signal, maxPages }) returns a promise of all items
in page order. fetchPage(cursor, { signal }) returns { items, next }. The first
cursor is undefined and next is null at the end. Reject repeated non-null
cursors with RangeError before fetching them again. maxPages must be a
positive integer and defaults to 100. Reject with RangeError if more pages
remain after maxPages. Check signal.aborted before each fetch and throw its
reason when aborted. Propagate fetch errors unchanged.
