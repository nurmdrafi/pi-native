// The newest appended record for each key supersedes earlier task states.
export function foldTasks(records) {
  const latest = new Map();
  for (const task of records) latest.set(task.key, task);
  return [...latest.values()];
}
