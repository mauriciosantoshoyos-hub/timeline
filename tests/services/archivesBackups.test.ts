import { describe, expect, it, vi } from 'vitest';
import { toArchiveDocument } from '../../src/lib/domain/archive';
import { makeArchiveService, archiveFileName } from '../../src/lib/services/archives';
import { startAutoBackup } from '../../src/lib/services/autoBackup';
import { makeBackupService } from '../../src/lib/services/backups';
import { makePdfService } from '../../src/lib/services/pdfExport';
import type { PdfDocument } from '../../src/lib/domain/pdf';
import { makeEvent, makeTimeline, year } from '../builders';
import {
	fakeCodec,
	makeFakeBackups,
	makeFakeClock,
	makeFakeFiles,
	makeFakeStore,
	makeSeqIds
} from '../fakes';

const setup = () => {
	const store = makeFakeStore();
	const files = makeFakeFiles();
	const clock = makeFakeClock(Date.UTC(2026, 9, 27, 12, 0));
	const archives = makeArchiveService({
		store,
		files,
		codec: fakeCodec,
		clock,
		newId: makeSeqIds('n')
	});
	const backupFiles = makeFakeBackups();
	const log = vi.fn();
	const backups = makeBackupService({ store, backups: backupFiles, archives, clock, keep: 2, log });
	store.timelines.set(
		't',
		makeTimeline({ id: 't', name: 'Rome: Rise & Fall', updatedAt: clock.now() })
	);
	store.events.set(
		'a',
		makeEvent({
			id: 'a',
			timelineId: 't',
			title: 'Founding',
			attributes: [
				{ id: 'x', type: 'image', label: 'map', value: 'upload:map.png' },
				{ id: 'y', type: 'parent_event', label: 'next', value: 'b' }
			]
		})
	);
	store.events.set(
		'b',
		makeEvent({ id: 'b', timelineId: 't', title: 'Fall', start: year(476), tags: ['war'] })
	);
	files.data.set('map.png', new Uint8Array([9, 9]));
	return { store, files, clock, archives, backups, backupFiles, log };
};

const pack = (doc: unknown, files: Record<string, Uint8Array> = {}) =>
	fakeCodec.pack({ json: JSON.stringify(doc), files: new Map(Object.entries(files)) });

describe('archive service', () => {
	it('exports a timeline with its uploaded files and a safe file name', async () => {
		const s = setup();
		const result = await s.archives.exportTimeline('t');
		expect(result.ok && result.value.fileName).toBe('Rome-Rise-Fall.zip');
		const entries = fakeCodec.unpack(result.ok ? result.value.bytes : new Uint8Array());
		expect(entries.ok && [...entries.value.files.keys()]).toEqual(['files/map.png']);
		expect(entries.ok && JSON.parse(entries.value.json).events).toHaveLength(2);
	});

	it('falls back to a default file name', () => {
		expect(archiveFileName('???')).toBe('timeline.zip');
	});

	it('fails the export when an uploaded file is missing on disk', async () => {
		const s = setup();
		s.files.data.clear();
		expect(await s.archives.exportTimeline('t')).toMatchObject({
			ok: false,
			error: { message: expect.stringContaining('map.png') }
		});
		expect((await s.archives.exportTimeline('nope')).ok).toBe(false);
	});

	it('imports an export as a new timeline with new ids, remapped parents, and copied files', async () => {
		const s = setup();
		const exported = await s.archives.exportTimeline('t');
		const result = await s.archives.importArchive(
			exported.ok ? exported.value.bytes : new Uint8Array()
		);
		expect(result).toMatchObject({
			ok: true,
			value: {
				timeline: { name: 'Rome: Rise & Fall', id: expect.stringMatching(/^n/) },
				notes: []
			}
		});
		const newId = result.ok ? result.value.timeline.id : '';
		const imported = await s.store.listEvents(newId);
		expect(imported).toHaveLength(2);
		const founding = imported.find((e) => e.title === 'Founding')!;
		const fall = imported.find((e) => e.title === 'Fall')!;
		expect(founding.attributes[1].value).toBe(fall.id);
		const newFile = founding.attributes[0].value.replace('upload:', '');
		expect(newFile).not.toBe('map.png');
		expect(s.files.data.get(newFile)).toEqual(new Uint8Array([9, 9]));
		expect(await s.store.listEvents('t')).toHaveLength(2);
	});

	it('saves nothing when the archive is invalid', async () => {
		const s = setup();
		const before = s.store.commits.length;
		expect(await s.archives.importArchive(new Uint8Array([1, 2, 3]))).toMatchObject({
			ok: false,
			error: { kind: 'invalid' }
		});
		expect(
			(await s.archives.importArchive(fakeCodec.pack({ json: '{oops', files: new Map() }))).ok
		).toBe(false);
		const doc = toArchiveDocument(makeTimeline(), [
			makeEvent({ attributes: [{ id: 'f', type: 'image', label: '', value: 'upload:gone.png' }] })
		]);
		expect(await s.archives.importArchive(pack(doc))).toMatchObject({
			ok: false,
			error: { message: expect.stringContaining('gone.png') }
		});
		expect(s.store.commits.length).toBe(before);
		expect(s.files.data.size).toBe(1);
	});

	it('imports a version 1 archive and reports links it had to drop', async () => {
		const s = setup();
		const event = (id: string, attributes: unknown[]) => ({
			id,
			title: id.toUpperCase(),
			date: year(10),
			duration: { amount: 2, unit: 'years' },
			summary: '',
			description: '',
			tags: [],
			style: makeEvent().style,
			attributes
		});
		const link = (id: string, value: string) => ({ id, type: 'event_link', label: '', value });
		const v1 = {
			schemaVersion: 1,
			timeline: { name: 'Old', start: year(0), end: year(100) },
			events: [
				event('a', []),
				event('b', [link('1', 'a')]),
				event('c', [link('2', 'a'), link('3', 'b')])
			]
		};
		const result = await s.archives.importArchive(pack(v1));
		expect(result).toMatchObject({
			ok: true,
			value: {
				notes: ['Removed the link from "C" to "B": an event can have only one Parent Event.']
			}
		});
		const imported = await s.store.listEvents(result.ok ? result.value.timeline.id : '');
		const byTitle = Object.fromEntries(imported.map((e) => [e.title, e]));
		expect(byTitle.A.end).toEqual(year(11));
		expect(byTitle.B.attributes).toMatchObject([{ type: 'parent_event', value: byTitle.A.id }]);
		expect(byTitle.C.attributes).toMatchObject([{ type: 'parent_event', value: byTitle.A.id }]);
	});

	it('ignores archive entries outside files/', async () => {
		const s = setup();
		const doc = toArchiveDocument(makeTimeline(), []);
		const result = await s.archives.importArchive(
			pack(doc, { 'other/x.txt': new Uint8Array([1]) })
		);
		expect(result.ok).toBe(true);
		expect(s.files.data.size).toBe(1);
	});
});

describe('backup service', () => {
	it('backs up changed timelines and skips unchanged ones', async () => {
		const s = setup();
		s.clock.advance(1000);
		expect(await s.backups.runBackups()).toBe(1);
		expect(await s.backups.runBackups()).toBe(0);
		s.clock.advance(1000);
		s.store.timelines.set('t', { ...s.store.timelines.get('t')!, updatedAt: s.clock.now() });
		s.clock.advance(1000);
		expect(await s.backups.runBackups()).toBe(1);
		expect(s.backupFiles.data.size).toBe(2);
	});

	it('backs up again when the timeline changes while a backup is being written', async () => {
		const s = setup();
		s.clock.advance(1000);
		const editDuringExport = async (id: string) => {
			const archive = await s.archives.exportTimeline(id);
			s.clock.advance(10);
			s.store.timelines.set('t', { ...s.store.timelines.get('t')!, updatedAt: s.clock.now() });
			s.clock.advance(10);
			return archive;
		};
		const backups = makeBackupService({
			store: s.store,
			backups: s.backupFiles,
			archives: { ...s.archives, exportTimeline: editDuringExport },
			clock: s.clock,
			keep: 5,
			log: s.log
		});
		const startedAt = s.clock.now();
		expect(await backups.runBackups()).toBe(1);
		expect((await backups.list()).map((b) => b.createdAt)).toEqual([startedAt]);
		expect(await s.backups.runBackups()).toBe(1);
	});

	it('keeps only the newest N backups per timeline', async () => {
		const s = setup();
		for (let i = 0; i < 4; i++) {
			s.clock.advance(1000);
			s.store.timelines.set('t', { ...s.store.timelines.get('t')!, updatedAt: s.clock.now() });
			await s.backups.runBackups();
		}
		const names = (await s.backups.list()).map((b) => b.createdAt);
		expect(names).toEqual([s.clock.now(), s.clock.now() - 1000]);
	});

	it('logs a failed backup and carries on', async () => {
		const s = setup();
		s.files.data.clear();
		expect(await s.backups.runBackups()).toBe(0);
		expect(s.log).toHaveBeenCalledWith(
			expect.stringContaining('Backup of "Rome: Rise & Fall" failed')
		);
	});

	it('lists backups newest first with the current timeline name', async () => {
		const s = setup();
		await s.backups.runBackups();
		await s.backupFiles.write('gone__5.zip', new Uint8Array());
		const list = await s.backups.list();
		expect(list.map((b) => b.timelineName)).toEqual(['Rome: Rise & Fall', null]);
	});

	it('restores a backup as a new timeline named with the backup time', async () => {
		const s = setup();
		await s.backups.runBackups();
		const [backup] = await s.backups.list();
		const result = await s.backups.restore(backup.fileName);
		expect(result).toMatchObject({
			ok: true,
			value: { timeline: { name: 'Rome: Rise & Fall (restored 2026-10-27 12:00)' } }
		});
		expect(s.store.timelines.size).toBe(2);
		expect((await s.backups.restore('missing__1.zip')).ok).toBe(false);
	});
});

describe('auto backup', () => {
	it('runs backups on each interval tick and can be stopped', async () => {
		const clock = makeFakeClock();
		const runBackups = vi.fn(async () => 1);
		const stop = startAutoBackup({
			clock,
			backups: { runBackups },
			intervalMs: 300_000,
			log: vi.fn()
		});
		expect(clock.tasks[0].ms).toBe(300_000);
		clock.tasks[0].task();
		await vi.waitFor(() => expect(runBackups).toHaveBeenCalledTimes(1));
		stop();
		expect(clock.tasks[0].stopped).toBe(true);
	});

	it('skips a tick while the previous run is still going', async () => {
		const clock = makeFakeClock();
		const gate = { release: () => {} };
		const runBackups = vi.fn(
			() => new Promise<number>((resolve) => (gate.release = () => resolve(0)))
		);
		startAutoBackup({ clock, backups: { runBackups }, intervalMs: 1, log: vi.fn() });
		clock.tasks[0].task();
		clock.tasks[0].task();
		expect(runBackups).toHaveBeenCalledTimes(1);
		gate.release();
		await vi.waitFor(() => {
			clock.tasks[0].task();
			expect(runBackups).toHaveBeenCalledTimes(2);
		});
	});

	it('logs errors instead of crashing', async () => {
		const clock = makeFakeClock();
		const log = vi.fn();
		const failures = [new Error('disk full'), 'weird'];
		const runBackups = vi.fn(async () => {
			throw failures.shift();
		});
		startAutoBackup({ clock, backups: { runBackups }, intervalMs: 1, log });
		clock.tasks[0].task();
		await vi.waitFor(() => expect(log).toHaveBeenCalledWith('Auto backup failed: disk full'));
		clock.tasks[0].task();
		await vi.waitFor(() => expect(log).toHaveBeenCalledWith('Auto backup failed: weird'));
	});
});

describe('pdf service', () => {
	const setupPdf = () => {
		const s = setup();
		const docs: PdfDocument[] = [];
		const pdf = makePdfService({
			store: s.store,
			render: async (doc) => (docs.push(doc), new Uint8Array([37]))
		});
		return { pdf, docs };
	};
	const titles = (doc: PdfDocument) =>
		doc.content.slice(2).map((c) => (c as { stack: { text: string }[] }).stack[0].text);

	it('renders all events sorted as requested', async () => {
		const { pdf, docs } = setupPdf();
		const result = await pdf.exportPdf('t', { sortKey: 'title', direction: 'asc' });
		expect(result).toEqual({
			ok: true,
			value: { fileName: 'Rome-Rise-Fall.pdf', bytes: new Uint8Array([37]) }
		});
		expect(titles(docs[0])).toEqual(['Fall', 'Founding']);
	});

	it('renders only events matching the current filter', async () => {
		const { pdf, docs } = setupPdf();
		await pdf.exportPdf('t', { scope: 'filtered', tags: ['war'], query: '' });
		expect(titles(docs[0])).toEqual(['Fall']);
	});

	it('validates options and reports a missing timeline', async () => {
		const { pdf } = setupPdf();
		expect((await pdf.exportPdf('t', { sortKey: 'size' as 'date' })).ok).toBe(false);
		expect((await pdf.exportPdf('nope', {})).ok).toBe(false);
	});
});
