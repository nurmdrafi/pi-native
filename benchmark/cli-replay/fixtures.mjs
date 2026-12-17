// Frozen, shared tool inputs for the provider-free CLI replays.
export const replayTasks = Object.freeze({
  'bugfix/t1': { path: 'src/paging.js', edits: [
    { oldText: 'Math.floor(total / pageSize)', newText: 'Math.ceil(total / pageSize)' },
    { oldText: 'page * pageSize + 1', newText: 'page * pageSize' },
  ] },
  'bugfix/t2': { path: 'src/search.js', edits: [
    { oldText: 'hay.indexOf(needle) > 0', newText: 'hay.indexOf(needle) !== -1' },
    { oldText: 's.slice(-suffix.length) === suffix && s.length > suffix.length', newText: 's.slice(-suffix.length) === suffix' },
  ] },
  'bugfix/t3': { path: 'src/timing.js', range: { offset: 19, limit: 9 }, edits: [
    { oldText: 'minutes / 60', newText: 'minutes * 60' },
    { oldText: 'Math.max(0, maximum, seconds)', newText: 'Math.min(maximum, Math.max(0, seconds))' },
  ] },
});
