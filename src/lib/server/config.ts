import { existsSync } from 'node:fs';
import { join } from 'node:path';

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
const DEFAULT_DATA_DIR = './data';
const SESSION_SECRET_FILE = 'session-secret';

const positiveNumber = (value: string | undefined, fallback: number): number => {
	const n = Number(value);
	return Number.isFinite(n) && n > 0 ? n : fallback;
};

export type Env = Readonly<Record<string, string | undefined>>;

/** The one folder that holds everything the app stores, unless a path is set individually. */
export const dataDir = (env: Env): string => env.DATA_DIR || DEFAULT_DATA_DIR;

export const sessionSecretPath = (env: Env): string => join(dataDir(env), SESSION_SECRET_FILE);

export const readConfig = (env: Env): Config => ({
	databaseUrl: env.DATABASE_URL || `file:${join(dataDir(env), 'timeline.db')}`,
	uploadsDir: env.UPLOADS_DIR || join(dataDir(env), 'uploads'),
	backupDir: env.BACKUP_DIR || join(dataDir(env), 'backups'),
	backupIntervalMs:
		positiveNumber(env.BACKUP_INTERVAL_MINUTES, DEFAULT_INTERVAL_MINUTES) * MS_PER_MINUTE,
	backupKeep: Math.floor(positiveNumber(env.BACKUP_KEEP, DEFAULT_KEEP))
});

/** Loads `.env` into process.env when present; variables already set take precedence. */
export const loadEnvFile = (path = '.env'): void => {
	if (existsSync(path)) process.loadEnvFile(path);
};
