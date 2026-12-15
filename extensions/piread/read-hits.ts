/** Keep dispatch, rendering, and coverage on the same read mode. */
export function readHits({ hits, offset, limit }: { hits?: unknown; offset?: unknown; limit?: unknown }): unknown {
  if (hits === null || (hits === "" && (offset != null || limit != null))) return undefined;
  // Some clients send null/undefined as strings for omitted optional arguments.
  return typeof hits === "string" && /^(?:null|undefined)$/i.test(hits.trim()) ? undefined : hits;
}
