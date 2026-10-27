import { existsSync } from 'node:fs';

export type Config = {
	readonly databaseUrl: string;
	readonly uploadsDir: string;
	readonly backupDir: string;
	readonly backupIntervalMs: number;
	readonly backupKeep: number;
};

const MS_PER_MINUTE = 60_000;
const DEFAULT_INTERVAL_MINUTES = 5;
const DEFAULT_KEEP = 20;

const positiveNumber = (value: string | undefined, fallback: number): number => {
	const n = Number(value);
	return Number.isFinite(n) && n > 0 ? n : fallback;
};

export type Env = Readonly<Record<string, string | undefined>>;

export const readConfig = (env: Env): Config => ({
	databaseUrl: env.DATABASE_URL || 'file:./data/timeline.db',
	uploadsDir: env.UPLOADS_DIR || './data/uploads',
	backupDir: env.BACKUP_DIR || './data/backups',
	backupIntervalMs:
		positiveNumber(env.BACKUP_INTERVAL_MINUTES, DEFAULT_INTERVAL_MINUTES) * MS_PER_MINUTE,
	backupKeep: Math.floor(positiveNumber(env.BACKUP_KEEP, DEFAULT_KEEP))
});

/** Loads `.env` into process.env when present; variables already set take precedence. */
export const loadEnvFile = (path = '.env'): void => {
	if (existsSync(path)) process.loadEnvFile(path);
};
