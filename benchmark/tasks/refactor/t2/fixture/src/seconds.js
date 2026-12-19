export function toSeconds(value) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw new RangeError('Invalid duration');
  }
  return value / 1000;
}
