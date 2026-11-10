import { formatTimestamp } from './dateFormat';

export type BackupInfo = {
	readonly fileName: string;
	readonly timelineId: string;
	readonly createdAt: number;
};

const SEPARATOR = '__';
const EXTENSION = '.zip';
const FILE_PATTERN = /^([A-Za-z0-9_-]+?)__(\d+)\.zip$/;

export const backupFileName = (timelineId: string, createdAt: number): string =>
	`${timelineId}${SEPARATOR}${createdAt}${EXTENSION}`;

/** Parses a backup file name; returns null for files that aren't backups. */
export const parseBackupFileName = (fileName: string): BackupInfo | null => {
	const match = FILE_PATTERN.exec(fileName);
	return match ? { fileName, timelineId: match[1], createdAt: Number(match[2]) } : null;
};

export const newestBackupTime = (backups: readonly BackupInfo[], timelineId: string): number =>
	backups
		.filter((b) => b.timelineId === timelineId)
		.reduce((max, b) => Math.max(max, b.createdAt), -Infinity);

/**
 * A timeline needs a backup when it may have changed since its newest backup.
 * Backup times are taken before the timeline is read, so a change in the same
 * millisecond may be missing from the backup and counts as a change.
 */
export const needsBackup = (
	timeline: { id: string; updatedAt: number },
	backups: readonly BackupInfo[]
): boolean => timeline.updatedAt >= newestBackupTime(backups, timeline.id);

/** Backups beyond the newest `keep` for one timeline. */
export const backupsToPrune = (
	backups: readonly BackupInfo[],
	timelineId: string,
	keep: number
): BackupInfo[] =>
	backups
		.filter((b) => b.timelineId === timelineId)
		.sort((a, b) => b.createdAt - a.createdAt)
		.slice(keep);

export const restoredName = (name: string, createdAt: number): string =>
	`${name} (restored ${formatTimestamp(createdAt)})`;
