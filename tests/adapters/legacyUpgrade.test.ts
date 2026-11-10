import { cp, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createClient } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import { migrate } from 'drizzle-orm/libsql/migrator';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openDatabase } from '../../src/lib/adapters/db/client';
import { makeDbStore } from '../../src/lib/adapters/db/store';
import { toDayNumber, type Precision } from '../../src/lib/domain/dates';
import { DEFAULT_STYLE } from '../../src/lib/domain/model';
import { day, year } from '../builders';

const MIGRATIONS = resolve('drizzle');

/** A migrations folder holding only the first migration: the schema older versions created. */
const firstMigrationOnly = async (dir: string): Promise<string> => {
	const folder = join(dir, 'v1-migrations');
	await mkdir(join(folder, 'meta'), { recursive: true });
	await cp(join(MIGRATIONS, '0000_init.sql'), join(folder, '0000_init.sql'));
	const journal = {
		version: '7',
		dialect: 'sqlite',
		entries: [{ idx: 0, version: '6', when: 1793074286792, tag: '0000_init', breakpoints: true }]
	};
	await writeFile(join(folder, 'meta', '_journal.json'), JSON.stringify(journal));
	return folder;
};

const STYLE = JSON.stringify(DEFAULT_STYLE);

type LegacyRow = {
	id: string;
	title: string;
	date: [number, number | null, number | null, Precision];
	duration?: [number, string];
};

const insertEvent = (e: LegacyRow) => {
	const [y, month, d, precision] = e.date;
	const startDay = toDayNumber({
		year: y,
		month: month ?? undefined,
		day: d ?? undefined,
		precision
	});
	return {
		sql: `INSERT INTO events (id, timeline_id, title, year, month, day, precision, start_day, end_day,
			duration_amount, duration_unit, summary, description, style, created_at, updated_at)
			VALUES (?, 't', ?, ?, ?, ?, ?, ?, 0, ?, ?, '', '', ?, 1, 1)`,
		args: [
			e.id,
			e.title,
			...e.date,
			startDay,
			e.duration?.[0] ?? null,
			e.duration?.[1] ?? null,
			STYLE
		]
	};
};

const insertLink = (id: string, eventId: string, target: string, position: number) => ({
	sql: `INSERT INTO event_attributes (id, event_id, position, type, label, value)
		VALUES (?, ?, ?, 'event_link', 'see', ?)`,
	args: [id, eventId, position, target]
});

describe('upgrading a database saved by an older version', () => {
	let dir: string;
	let file: string;

	beforeEach(async () => {
		dir = await mkdtemp(join(tmpdir(), 'timeline-upgrade-'));
		file = `file:${join(dir, 'old.db')}`;
		const client = createClient({ url: file });
		await migrate(drizzle(client), { migrationsFolder: await firstMigrationOnly(dir) });
		await client.batch([
			`INSERT INTO timelines (id, name, start, end, created_at, updated_at)
				VALUES ('t', 'Old', '{"year":0,"precision":"year"}', '{"year":2000,"precision":"year"}', 1, 1)`,
			insertEvent({
				id: 'war',
				title: 'War',
				date: [1914, null, null, 'year'],
				duration: [4, 'years']
			}),
			insertEvent({
				id: 'battle',
				title: 'Battle',
				date: [1916, 7, 1, 'day'],
				duration: [3, 'days']
			}),
			insertEvent({ id: 'peace', title: 'Peace', date: [1919, null, null, 'year'] }),
			insertLink('l1', 'battle', 'war', 0),
			insertLink('l2', 'battle', 'peace', 1),
			insertLink('l3', 'peace', 'peace', 0)
		]);
		client.close();
	});

	afterEach(async () => {
		await rm(dir, { recursive: true, force: true });
	});

	it('converts durations to end dates and first links to Parent Events', async () => {
		const db = await openDatabase(file, MIGRATIONS);
		const store = makeDbStore(db.db, () => 1);
		const war = await store.getEvent('war');
		const battle = await store.getEvent('battle');
		const peace = await store.getEvent('peace');
		db.close();
		expect([war?.start, war?.end]).toEqual([year(1914), year(1917)]);
		expect([battle?.start, battle?.end]).toEqual([day(1916, 7, 1), day(1916, 7, 3)]);
		expect(peace?.end).toEqual(year(1919));
		expect(battle?.attributes).toEqual([
			{ id: 'l1', type: 'parent_event', label: 'see', value: 'war' }
		]);
		expect(peace?.attributes).toEqual([]);
	});

	it('reports each link it could not keep, once', async () => {
		const first = await openDatabase(file, MIGRATIONS);
		first.close();
		expect(first.upgradeNotes).toEqual([
			'Removed the link from "Battle" to "Peace": an event can have only one Parent Event.',
			'Removed the link from "Peace" to "Peace": it would break the sub-event rules (a loop, a missing event, or more than 3 levels).'
		]);
		const again = await openDatabase(file, MIGRATIONS);
		again.close();
		expect(again.upgradeNotes).toEqual([]);
	});

	it('refuses to upgrade a corrupted legacy duration', async () => {
		const client = createClient({ url: file });
		await client.execute("UPDATE events SET duration_unit = 'fortnights' WHERE id = 'war'");
		client.close();
		await expect(openDatabase(file, MIGRATIONS)).rejects.toThrow(
			'Cannot upgrade duration of event war in the database'
		);
	});

	it('orders events by their converted start day', async () => {
		const db = await openDatabase(file, MIGRATIONS);
		const ids = (await makeDbStore(db.db, () => 1).listEvents('t')).map((e) => e.id);
		db.close();
		expect(ids).toEqual(['war', 'battle', 'peace']);
	});
});
