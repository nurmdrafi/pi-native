import { getTask } from './manifests.mjs';

// Older fixtures predate allowedChanges in task.json.
const legacyScopes = {
  'feature/t1': ['src/cli-core.js'], 'feature/t2': ['src/slug.js'],
  'refactor/t1': ['src/prices.js', 'src/tax.js'], 'test-repair/t1': ['src/case.test.js'],
};

export function scopedTask(tasksRoot, id) {
  const task = getTask(tasksRoot, id);
  const allowedChanges = task.allowedChanges ?? legacyScopes[id];
  if (!allowedChanges?.length) throw new Error(`Missing allowedChanges for ${id}`);
  return { ...task, allowedChanges: [...allowedChanges] };
}
