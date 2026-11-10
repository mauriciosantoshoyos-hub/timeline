import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { strToU8, zipSync } from 'fflate';
import { sql } from 'drizzle-orm';
import { openDatabase } from '../../src/lib/adapters/db/client';
import { makeDbStore } from '../../src/lib/adapters/db/store';
import { makeBackupFiles } from '../../src/lib/adapters/backups/backupFiles';
import { makeFileStore } from '../../src/lib/adapters/files/fileStore';
import { makeZipCodec } from '../../src/lib/adapters/export/zip';

const zipCodec = makeZipCodec();
import { renderPdf } from '../../src/lib/adapters/export/pdf';
import { randomIds, systemClock } from '../../src/lib/adapters/system';
import { buildPdfDocument } from '../../src/lib/domain/pdf';
import { day, makeEvent, makeTimeline, year } from '../builders';

const MIGRATIONS = resolve('drizzle');

describe('libSQL store', () => {
	let dir: string;
	let db: Awaited<ReturnType<typeof openDatabase>>;
	let store: ReturnType<typeof makeDbStore>;

	beforeEach(async () => {
		dir = await mkdtemp(join(tmpdir(), 'timeline-db-'));
		db = await openDatabase(`file:${join(dir, 'nested', 'test.db')}`, MIGRATIONS);
		store = makeDbStore(db.db, () => 42);
	});

	afterEach(async () => {
		db.close();
		await rm(dir, { recursive: true, force: true });
	});

	const timeline = makeTimeline({ id: 't', start: year(-500), end: year(500) });
	const full = makeEvent({
		id: 'e1',
		timelineId: 't',
		title: 'Full',
		start: day(-44, 3, 15),
		end: { year: -44, month: 6, precision: 'month' },
		summary: 'sum',
		description: '**desc**',
		tags: ['b', 'a'],
		style: { font: 'serif', textColor: '#000000', fillColor: '#ff0000', shape: 'diamond' },
		attributes: [
			{ id: 'x1', type: 'text', label: 'Where', value: 'Rome' },
			{ id: 'x2', type: 'image', label: 'Pic', value: 'upload:pic.png' },
			{ id: 'x3', type: 'parent_event', label: '', value: 'e2' }
		]
	});
	const point = makeEvent({
		id: 'e2',
		timelineId: 't',
		title: 'Point',
		start: { year: 10, month: 6, precision: 'month' }
	});
	const yearOnly = makeEvent({ id: 'e3', timelineId: 't', title: 'Year', start: year(-100) });

	it('round-trips timelines and events with every field', async () => {
		await store.commit({ timelines: [timeline], events: [full, point, yearOnly] });
		expect(await store.listTimelines()).toEqual([timeline]);
		expect(await store.getEvent('e3')).toEqual(yearOnly);
		expect(await store.getTimeline('t')).toEqual(timeline);
		expect(await store.getEvent('e1')).toEqual({ ...full, tags: ['a', 'b'] });
		expect(await store.getEvent('e2')).toEqual(point);
		expect((await store.listEvents('t')).map((e) => e.id)).toEqual(['e3', 'e1', 'e2']);
	});

	it('returns null and empty lists for unknown ids', async () => {
		expect(await store.getTimeline('nope')).toBeNull();
		expect(await store.getEvent('nope')).toBeNull();
		expect(await store.listEvents('nope')).toEqual([]);
	});

	it('stores day numbers for the start and end of each event', async () => {
		await store.commit({ timelines: [timeline], events: [full] });
		const rows = await db.db.all<{ start_day: number; end_day: number }>(
			sql`select start_day, end_day from events`
		);
		// 15 March through the whole of June, inclusive: 17 + 30 + 31 + 30 days.
		expect(rows[0].end_day - rows[0].start_day).toBe(108);
	});

	it('replaces attributes and tags on update, keeping created_at', async () => {
		await store.commit({ timelines: [timeline], events: [full] });
		const later = makeDbStore(db.db, () => 99);
		await later.commit({ events: [{ ...full, tags: ['c'], attributes: [] }] });
		expect(await store.getEvent('e1')).toMatchObject({ tags: ['c'], attributes: [] });
		const [row] = await db.db.all<{ created_at: number; updated_at: number }>(
			sql`select created_at, updated_at from events`
		);
		expect(row).toEqual({ created_at: 42, updated_at: 99 });
	});

	it('updates a timeline in place', async () => {
		await store.commit({ timelines: [timeline] });
		await store.commit({ timelines: [{ ...timeline, name: 'Renamed' }] });
		expect((await store.listTimelines()).map((t) => t.name)).toEqual(['Renamed']);
	});

	it('deletes events with their attributes and tags', async () => {
		await store.commit({ timelines: [timeline], events: [full, point] });
		await store.commit({ deleteEventIds: ['e1'] });
		expect((await store.listEvents('t')).map((e) => e.id)).toEqual(['e2']);
		const [{ n }] = await db.db.all<{ n: number }>(sql`select count(*) as n from event_attributes`);
		expect(n).toBe(0);
	});

	it('deletes a timeline with all of its events', async () => {
		await store.commit({
			timelines: [timeline, { ...timeline, id: 'u', name: 'Other' }],
			events: [full, point]
		});
		await store.commit({ deleteTimelineIds: ['t'] });
		expect((await store.listTimelines()).map((t) => t.id)).toEqual(['u']);
		const [{ n }] = await db.db.all<{ n: number }>(sql`select count(*) as n from event_tags`);
		expect(n).toBe(0);
	});

	it('deletes an empty timeline', async () => {
		await store.commit({ timelines: [timeline] });
		await store.commit({ deleteTimelineIds: ['t'], deleteEventIds: [] });
		expect(await store.listTimelines()).toEqual([]);
	});

	it('lists upload names referenced by attributes', async () => {
		await store.commit({ timelines: [timeline], events: [full, point] });
		expect(await store.usedUploads()).toEqual(new Set(['pic.png']));
	});

	it('rolls back the whole batch when any write fails', async () => {
		await store.commit({ timelines: [timeline] });
		const broken = { ...point, id: 'e3', title: null as unknown as string };
		await expect(store.commit({ events: [full, broken] })).rejects.toThrow();
		expect(await store.listEvents('t')).toEqual([]);
	});

	it('fails loudly on corrupted rows', async () => {
		await store.commit({ timelines: [timeline], events: [point] });
		await db.db.run(sql`update events set style = '{"shape":"blob"}'`);
		await expect(store.getEvent('e2')).rejects.toThrow('Corrupted style of event e2');
		await db.db.run(sql`update events set month = 13, style = ${JSON.stringify(point.style)}`);
		await expect(store.getEvent('e2')).rejects.toThrow('Corrupted start date of event e2');
		await db.db.run(sql`update timelines set start = '{"year":1}'`);
		await expect(store.getTimeline('t')).rejects.toThrow('Corrupted start date of timeline t');
	});

	it('opens an in-memory database', async () => {
		const mem = await openDatabase('file::memory:', MIGRATIONS);
		expect(await makeDbStore(mem.db, () => 1).listTimelines()).toEqual([]);
		mem.close();
	});
});

describe('file and backup folders', () => {
	let dir: string;
	beforeEach(async () => {
		dir = await mkdtemp(join(tmpdir(), 'timeline-files-'));
	});
	afterEach(() => rm(dir, { recursive: true, force: true }));

	it('writes, reads, lists, and removes files, creating the folder on demand', async () => {
		const files = makeFileStore(join(dir, 'uploads'));
		expect(await files.list()).toEqual([]);
		await files.write('a.png', new Uint8Array([1, 2]));
		expect(await files.read('a.png')).toEqual(new Uint8Array([1, 2]));
		expect(await files.list()).toEqual(['a.png']);
		await files.remove('a.png');
		await files.remove('a.png');
		expect(await files.read('a.png')).toBeNull();
	});

	it('keeps names inside the folder', async () => {
		const files = makeFileStore(join(dir, 'uploads'));
		await files.write('../escape.txt', new Uint8Array([1]));
		expect(await files.list()).toEqual(['escape.txt']);
	});

	it('lists only backup files', async () => {
		const backups = makeBackupFiles(dir);
		await backups.write('t1__100.zip', new Uint8Array([1]));
		await writeFile(join(dir, 'notes.txt'), 'x');
		expect(await backups.list()).toEqual([
			{ fileName: 't1__100.zip', timelineId: 't1', createdAt: 100 }
		]);
		expect(await backups.read('t1__100.zip')).toEqual(new Uint8Array([1]));
		await backups.remove('t1__100.zip');
		expect(await backups.list()).toEqual([]);
	});
});

describe('zip codec', () => {
	it('packs and unpacks timeline.json with files', () => {
		const bytes = zipCodec.pack({
			json: '{"a":1}',
			files: new Map([['files/x.bin', new Uint8Array([7])]])
		});
		expect(zipCodec.unpack(bytes)).toEqual({
			ok: true,
			value: { json: '{"a":1}', files: new Map([['files/x.bin', new Uint8Array([7])]]) }
		});
	});

	it('rejects bytes that are not a zip', () => {
		expect(zipCodec.unpack(new Uint8Array([1, 2, 3]))).toEqual({
			ok: false,
			error: 'The file is not a valid .zip archive. Choose a timeline export.'
		});
	});

	it('rejects archives that unpack beyond the size limit', () => {
		const bytes = zipCodec.pack({
			json: '{}',
			files: new Map([['files/big', new Uint8Array(100)]])
		});
		expect(makeZipCodec(50).unpack(bytes)).toEqual({
			ok: false,
			error: 'The archive is too large to import.'
		});
	});

	it('rejects a zip without timeline.json', () => {
		expect(zipCodec.unpack(zipSync({ 'other.txt': strToU8('x') })).ok).toBe(false);
	});
});

describe('pdf renderer', () => {
	it('renders a PDF document', async () => {
		const doc = buildPdfDocument(makeTimeline(), [makeEvent({ summary: '– 12,000 BC' })], {
			key: 'date',
			direction: 'asc'
		});
		const bytes = await renderPdf(doc);
		expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe('%PDF-');
	});
});

describe('system adapters', () => {
	it('reads the clock and runs and stops interval tasks', async () => {
		expect(Math.abs(systemClock.now() - Date.now())).toBeLessThan(1000);
		const calls: number[] = [];
		const stop = systemClock.every(5, () => calls.push(1));
		await new Promise((r) => setTimeout(r, 30));
		stop();
		expect(calls.length).toBeGreaterThan(0);
	});

	it('generates unique ids', () => {
		expect(randomIds()).not.toBe(randomIds());
	});
});
