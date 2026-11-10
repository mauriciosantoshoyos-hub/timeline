import { describe, expect, it } from 'vitest';
import { readConfig, sessionSecretPath } from '../../src/lib/server/config';

describe('storage configuration', () => {
	it('keeps everything under ./data by default', () => {
		expect(readConfig({})).toMatchObject({
			databaseUrl: 'file:data/timeline.db',
			uploadsDir: 'data/uploads',
			backupDir: 'data/backups'
		});
		expect(sessionSecretPath({})).toBe('data/session-secret');
	});

	it('puts the database, uploads, backups, and session secret in DATA_DIR', () => {
		const env = { DATA_DIR: '/srv/timeline' };
		expect(readConfig(env)).toMatchObject({
			databaseUrl: 'file:/srv/timeline/timeline.db',
			uploadsDir: '/srv/timeline/uploads',
			backupDir: '/srv/timeline/backups'
		});
		expect(sessionSecretPath(env)).toBe('/srv/timeline/session-secret');
	});

	it('still lets each storage path be set individually', () => {
		expect(
			readConfig({
				DATA_DIR: '/srv/timeline',
				DATABASE_URL: 'file:/fast/timeline.db',
				UPLOADS_DIR: '/big/uploads',
				BACKUP_DIR: '/other/backups'
			})
		).toMatchObject({
			databaseUrl: 'file:/fast/timeline.db',
			uploadsDir: '/big/uploads',
			backupDir: '/other/backups'
		});
	});

	it('uses safe backup defaults for invalid numbers', () => {
		expect(readConfig({ BACKUP_INTERVAL_MINUTES: 'x', BACKUP_KEEP: '-1' })).toMatchObject({
			backupIntervalMs: 300_000,
			backupKeep: 20
		});
	});
});
