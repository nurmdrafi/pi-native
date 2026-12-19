export function parseLimit(value) {
  const limit = parseInt(value, 10);
  if (limit < 1 || limit > 100) throw new RangeError('Invalid limit');
  return limit;
}
