import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';

/** Byte storage in one flat folder. Names are reduced to their base name to stay inside it. */
export const makeDirStore = (dir: string) => {
	const pathOf = (name: string): string => join(dir, basename(name));
	return {
		write: async (name: string, bytes: Uint8Array): Promise<void> => {
			await mkdir(dir, { recursive: true });
			await writeFile(pathOf(name), bytes);
		},
		read: async (name: string): Promise<Uint8Array | null> => {
			try {
				return new Uint8Array(await readFile(pathOf(name)));
			} catch {
				return null;
			}
		},
		remove: (name: string): Promise<void> => rm(pathOf(name), { force: true }),
		list: async (): Promise<string[]> => {
			try {
				return (await readdir(dir, { withFileTypes: true }))
					.filter((e) => e.isFile())
					.map((e) => e.name);
			} catch {
				return [];
			}
		}
	};
};
