import { parseBackupFileName, type BackupInfo } from '../../domain/backups';
import type { BackupFiles } from '../../services/deps';
import { makeDirStore } from '../files/dirStore';

export const makeBackupFiles = (dir: string): BackupFiles => {
	const store = makeDirStore(dir);
	return {
		list: async () =>
			(await store.list())
				.map(parseBackupFileName)
				.filter((b): b is BackupInfo => b !== null),
		write: store.write,
		read: store.read,
		remove: store.remove
	};
};
