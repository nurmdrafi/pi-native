import { lstatSync, mkdirSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';

export const singletonFiles = ['SingletonLock', 'SingletonSocket', 'SingletonCookie'];

export function prepareProfile(directory) {
	mkdirSync(directory, { recursive: true });
	if (!lstatSync(directory).isDirectory()) {
		throw new Error('Chrome profile directory must be a directory, not a symlink');
	}
	for (const name of singletonFiles) {
		try {
			unlinkSync(join(directory, name));
		} catch (error) {
			if (error.code !== 'ENOENT') throw error;
		}
	}
}
