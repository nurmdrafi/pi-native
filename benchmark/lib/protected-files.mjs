import { lstatSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

// Metadata can reveal writes to protected fixture files even when their
// original contents were restored before final grading.
export function snapshotProtectedFiles(fixture, workdir, allowedChanges) {
  const allowed = new Set(allowedChanges);
  const snapshot = new Map();
  function fingerprint(path) {
    try {
      const s = lstatSync(path, { bigint: true });
      return [s.dev, s.ino, s.mode, s.size, s.mtimeNs, s.ctimeNs].join(':');
    } catch (error) {
      if (error.code === 'ENOENT') return null;
      throw error;
    }
  }
  function walk(dir, prefix) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = prefix + entry.name;
      if (entry.isDirectory()) walk(join(dir, entry.name), path + '/');
      else if (!allowed.has(path)) snapshot.set(path, fingerprint(join(workdir, path)));
    }
  }
  walk(fixture, '');
  return snapshot;
}

export function protectedFileEvidence(snapshot, workdir) {
  const changed = [];
  for (const [path, before] of snapshot) {
    let after;
    try {
      const s = lstatSync(join(workdir, path), { bigint: true });
      after = [s.dev, s.ino, s.mode, s.size, s.mtimeNs, s.ctimeNs].join(':');
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      after = null;
    }
    if (after !== before) changed.push(path);
  }
  return { name: 'protected-file-metadata', pass: changed.length === 0,
    detail: changed.length ? 'Protected file metadata changed: ' + changed.join(', ')
      : 'Protected fixture file metadata unchanged' };
}
