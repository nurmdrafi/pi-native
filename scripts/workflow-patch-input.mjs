export function validPatch(scope, path) {
  return ['staged', 'unstaged'].includes(scope) && typeof path === 'string' &&
    path.length <= 1024 && !/[\\\p{Cc}\p{Cf}]/u.test(path) &&
    path.split('/').every((part) => part && part !== '.' && part !== '..');
}
