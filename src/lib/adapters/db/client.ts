import { createClient } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import { migrate } from 'drizzle-orm/libsql/migrator';
import { mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import { upgradeLegacyData } from './legacyUpgrade';

const FILE_PREFIX = 'file:';

/**
 * Opens the local SQLite database, creating its folder, applies migrations, and upgrades data
 * saved by older versions. `upgradeNotes` lists anything the upgrade had to drop.
 */
export const openDatabase = async (url: string, migrationsFolder: string) => {
	if (url.startsWith(FILE_PREFIX) && url !== `${FILE_PREFIX}:memory:`)
		await mkdir(dirname(url.slice(FILE_PREFIX.length)), { recursive: true });
	const client = createClient({ url });
	const db = drizzle(client);
	await migrate(db, { migrationsFolder });
	const upgradeNotes = await upgradeLegacyData(client);
	return { db, upgradeNotes, close: () => client.close() };
};
