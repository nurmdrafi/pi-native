# Search scoping and recovery, Home Mac

Run node benchmark/pibash-search-recovery.mjs. The offline Home Mac replay uses fixed synthetic fixtures and the installed pibash/piread tools.

For a match in a known file, a scoped search returned the same exact path, line and text in one call and 33 visible bytes. Broad search followed by a saved-output page used two calls and 1,458 bytes. This does not imply a scoped search answers repository-wide questions. When all matches were required, paging the existing receipt recovered every line (181 and 90 matches in the two broader fixtures) without running the search again. No match and partial results retained separate exit statuses.

These are visible bytes, not token or latency measurements. The merged 14-day evidence also only links paging when a structured receipt is present, so it cannot establish the fraction of all searches recovered.
