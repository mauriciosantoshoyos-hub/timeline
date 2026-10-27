import { resolve } from 'node:path';
import { openDatabase } from '../adapters/db/client';
import { makeDbStore } from '../adapters/db/store';
import { makeBackupFiles } from '../adapters/backups/backupFiles';
import { renderPdf } from '../adapters/export/pdf';
import { makeZipCodec } from '../adapters/export/zip';
import { makeFileStore } from '../adapters/files/fileStore';
import { randomIds, systemClock } from '../adapters/system';
import { makeArchiveService } from '../services/archives';
import { startAutoBackup } from '../services/autoBackup';
import { makeBackupService } from '../services/backups';
import { makeEventService } from '../services/events';
import { makePdfService } from '../services/pdfExport';
import { makeTimelineService } from '../services/timelines';
import { makeUploadService } from '../services/uploads';
import { loadEnvFile, readConfig, type Config } from './config';

/** The only place that knows the concrete implementations. */
export const createApp = async (config: Config) => {
	const { db } = await openDatabase(config.databaseUrl, resolve('drizzle'));
	const clock = systemClock;
	const newId = randomIds;
	const store = makeDbStore(db, clock.now);
	const files = makeFileStore(config.uploadsDir);
	const log = (message: string) => console.error(`[timeline] ${message}`);
	const archives = makeArchiveService({ store, files, codec: makeZipCodec(), clock, newId });
	const backups = makeBackupService({
		store,
		backups: makeBackupFiles(config.backupDir),
		archives,
		clock,
		keep: config.backupKeep,
		log
	});
	const stopAutoBackup = startAutoBackup({
		clock,
		backups,
		intervalMs: config.backupIntervalMs,
		log
	});
	return {
		timelines: makeTimelineService({ store, files, clock, newId }),
		events: makeEventService({ store, files, clock, newId }),
		uploads: makeUploadService({ files, newId }),
		pdf: makePdfService({ store, render: renderPdf }),
		archives,
		backups,
		stop: stopAutoBackup
	};
};

export type App = Awaited<ReturnType<typeof createApp>>;

// Kept on globalThis so Vite's hot reload reuses one app instead of starting a second
// backup timer each time this module is re-evaluated.
const holder = globalThis as typeof globalThis & { __timelineApp?: Promise<App> };

export const getApp = (): Promise<App> => {
	if (!holder.__timelineApp) {
		loadEnvFile();
		holder.__timelineApp = createApp(readConfig(process.env));
	}
	return holder.__timelineApp;
};
