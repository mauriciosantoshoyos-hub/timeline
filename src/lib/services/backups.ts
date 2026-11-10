import {
	backupFileName,
	backupsToPrune,
	needsBackup,
	restoredName,
	type BackupInfo
} from '../domain/backups';
import type { Timeline } from '../domain/model';
import type { ArchiveService, ImportedTimeline } from './archives';
import type { BackupFiles, Clock, TimelineStore } from './deps';
import { notFound, type AppResult } from './errors';

type Deps = {
	store: TimelineStore;
	backups: BackupFiles;
	archives: ArchiveService;
	clock: Clock;
	keep: number;
	log: (message: string) => void;
};

export type BackupListItem = BackupInfo & { readonly timelineName: string | null };

export const makeBackupService = ({ store, backups, archives, clock, keep, log }: Deps) => {
	const backupTimeline = async (timeline: Timeline, existing: BackupInfo[]): Promise<boolean> => {
		// Taken before reading, so edits made during the export trigger another backup.
		const createdAt = clock.now();
		const archive = await archives.exportTimeline(timeline.id);
		if (!archive.ok) {
			log(`Backup of "${timeline.name}" failed: ${archive.error.message}`);
			return false;
		}
		const fileName = backupFileName(timeline.id, createdAt);
		await backups.write(fileName, archive.value.bytes);
		const all = [...existing, { fileName, timelineId: timeline.id, createdAt }];
		await Promise.all(
			backupsToPrune(all, timeline.id, keep).map((b) => backups.remove(b.fileName))
		);
		return true;
	};

	/** Backs up every timeline that changed since its newest backup. Returns how many were saved. */
	const runBackups = async (): Promise<number> => {
		const existing = await backups.list();
		const due = (await store.listTimelines()).filter((t) => needsBackup(t, existing));
		let saved = 0;
		for (const timeline of due) if (await backupTimeline(timeline, existing)) saved += 1;
		return saved;
	};

	const list = async (): Promise<BackupListItem[]> => {
		const names = new Map((await store.listTimelines()).map((t) => [t.id, t.name]));
		return (await backups.list())
			.sort((a, b) => b.createdAt - a.createdAt)
			.map((b) => ({ ...b, timelineName: names.get(b.timelineId) ?? null }));
	};

	/** Restores a backup as a new timeline so nothing is overwritten. */
	const restore = async (fileName: string): Promise<AppResult<ImportedTimeline>> => {
		const info = (await backups.list()).find((b) => b.fileName === fileName);
		const bytes = info ? await backups.read(fileName) : null;
		if (!info || !bytes) return notFound('Backup');
		return archives.importArchive(bytes, (name) => restoredName(name, info.createdAt));
	};

	return { runBackups, list, restore };
};

export type BackupService = ReturnType<typeof makeBackupService>;
