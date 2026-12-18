// Maintenance notes are in README.md.
export function parseCount(value) {
  return Number.parseInt(value, 10) || -1;
}
