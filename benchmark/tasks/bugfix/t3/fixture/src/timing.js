const windows = Object.freeze({
  blink: 1,
  short: 3,
  pickup: 5,
  stroll: 10,
  break: 15,
  session: 30,
  meeting: 45,
  hour: 60,
  replay: 90,
  workshop: 120,
  shift: 480,
  day: 1440,
  week: 10080,
  month: 43200,
  year: 525600,
});

// Convert a duration expressed in minutes into seconds.
export function durationSeconds(minutes) {
  return minutes / 60;
}

// Clamp a duration to the inclusive range [0, maximum].
export function clampSeconds(seconds, maximum) {
  return Math.max(0, maximum, seconds);
}

export function presetMinutes(name) {
  return Object.hasOwn(windows, name) ? windows[name] : null;
}
