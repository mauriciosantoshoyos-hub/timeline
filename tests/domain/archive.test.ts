import { describe, expect, it } from 'vitest';
import {
	archiveUploads,
	parseArchiveDocument,
	remapEvents,
	SCHEMA_VERSION,
	toArchiveDocument
} from '../../src/lib/domain/archive';
import {
	backupFileName,
	backupsToPrune,
	needsBackup,
	newestBackupTime,
	parseBackupFileName,
	restoredName
} from '../../src/lib/domain/backups';
import { buildPdfDocument, markdownToPlainText } from '../../src/lib/domain/pdf';
import { describeZodError, eventInputSchema } from '../../src/lib/domain/schemas';
import { eventInput, makeEvent, makeTimeline, year } from '../builders';

const timeline = makeTimeline({ start: year(0), end: year(100) });
const events = [
	makeEvent({
		id: 'a',
		attributes: [
			{ id: 'x', type: 'event_link', label: 'next', value: 'b' },
			{ id: 'y', type: 'image', label: 'pic', value: 'upload:p.png' },
			{ id: 'z', type: 'text', label: 'note', value: 'hi' }
		]
	}),
	makeEvent({
		id: 'b',
		date: year(50),
		attributes: [{ id: 'w', type: 'document', label: '', value: 'upload:p.png' }]
	})
];
const doc = () => JSON.parse(JSON.stringify(toArchiveDocument(timeline, events)));

describe('archive document', () => {
	it('includes the schema version and drops ids that belong to the database', () => {
		const d = toArchiveDocument(timeline, events);
		expect(d.schemaVersion).toBe(SCHEMA_VERSION);
		expect(d.timeline).toEqual({ name: 'History', start: year(0), end: year(100) });
		expect(d.events[0]).not.toHaveProperty('timelineId');
	});

	it('lists unique uploads', () => {
		expect(archiveUploads(toArchiveDocument(timeline, events))).toEqual(['p.png']);
	});

	it('parses a valid document', () => {
		expect(parseArchiveDocument(doc(), new Set(['p.png'])).ok).toBe(true);
	});

	it('rejects invalid JSON shapes with a readable message', () => {
		const result = parseArchiveDocument({ schemaVersion: 1, timeline: {}, events: [] }, new Set());
		expect(result.ok).toBe(false);
		expect(!result.ok && result.error).toMatch(/^Invalid timeline.json: timeline.name/);
	});

	it('rejects an unknown schema version', () => {
		expect(parseArchiveDocument({ ...doc(), schemaVersion: 99 }, new Set(['p.png'])).ok).toBe(
			false
		);
	});

	it('rejects an invalid timeline range', () => {
		const bad = { ...doc(), timeline: { name: 'x', start: year(10), end: year(1) } };
		expect(parseArchiveDocument(bad, new Set(['p.png']))).toMatchObject({ ok: false });
	});

	it('rejects duplicate event ids', () => {
		const d = doc();
		d.events[1].id = 'a';
		d.events[0].attributes = [];
		expect(parseArchiveDocument(d, new Set(['p.png']))).toEqual({
			ok: false,
			error: 'Each event in the archive needs a unique id.'
		});
	});

	it('rejects events outside the timeline range', () => {
		const d = doc();
		d.events[1].date = year(500);
		expect(parseArchiveDocument(d, new Set(['p.png']))).toEqual({
			ok: false,
			error: 'Event "Event" falls outside the timeline range.'
		});
	});

	it('rejects links to events that are not in the archive', () => {
		const d = doc();
		d.events[0].attributes[0].value = 'elsewhere';
		expect(parseArchiveDocument(d, new Set(['p.png'])).ok).toBe(false);
	});

	it('rejects a document that references a missing file', () => {
		expect(parseArchiveDocument(doc(), new Set())).toEqual({
			ok: false,
			error: 'The archive is missing the file "p.png".'
		});
	});

	it('remaps event ids, links, and upload names', () => {
		const ids = ['n1', 'n2', 'n3', 'n4'];
		const remapped = remapEvents(
			toArchiveDocument(timeline, events).events,
			'tl-new',
			{
				events: new Map([
					['a', 'A'],
					['b', 'B']
				]),
				uploads: new Map([['p.png', 'q.png']])
			},
			() => ids.shift()!
		);
		expect(remapped.map((e) => [e.id, e.timelineId])).toEqual([
			['A', 'tl-new'],
			['B', 'tl-new']
		]);
		expect(remapped[0].attributes.map((a) => [a.id, a.value])).toEqual([
			['n1', 'B'],
			['n2', 'upload:q.png'],
			['n3', 'hi']
		]);
	});

	it('keeps unmapped ids and names unchanged', () => {
		const [e] = remapEvents(
			toArchiveDocument(timeline, events).events,
			't',
			{ events: new Map(), uploads: new Map() },
			() => 'id'
		);
		expect(e.id).toBe('a');
		expect(e.attributes.map((a) => a.value)).toEqual(['b', 'upload:p.png', 'hi']);
	});
});

describe('backups', () => {
	const list = [
		{ fileName: 'a__1.zip', timelineId: 'a', createdAt: 1 },
		{ fileName: 'a__3.zip', timelineId: 'a', createdAt: 3 },
		{ fileName: 'a__2.zip', timelineId: 'a', createdAt: 2 },
		{ fileName: 'b__9.zip', timelineId: 'b', createdAt: 9 }
	];

	it('names backup files by timeline and time, and parses them back', () => {
		expect(backupFileName('abc-1', 42)).toBe('abc-1__42.zip');
		expect(parseBackupFileName('abc-1__42.zip')).toEqual({
			fileName: 'abc-1__42.zip',
			timelineId: 'abc-1',
			createdAt: 42
		});
		expect(parseBackupFileName('notes.txt')).toBeNull();
	});

	it('needs a backup only when the timeline may have changed since its newest backup', () => {
		expect(newestBackupTime(list, 'a')).toBe(3);
		expect(needsBackup({ id: 'a', updatedAt: 2 }, list)).toBe(false);
		// A same-millisecond change may have missed the snapshot, so it is backed up again.
		expect(needsBackup({ id: 'a', updatedAt: 3 }, list)).toBe(true);
		expect(needsBackup({ id: 'a', updatedAt: 4 }, list)).toBe(true);
		expect(needsBackup({ id: 'new', updatedAt: 0 }, list)).toBe(true);
	});

	it('prunes all but the newest N backups of one timeline', () => {
		expect(backupsToPrune(list, 'a', 2).map((b) => b.fileName)).toEqual(['a__1.zip']);
		expect(backupsToPrune(list, 'b', 2)).toEqual([]);
	});

	it('names restored timelines with the backup time', () => {
		expect(restoredName('Rome', Date.UTC(2026, 0, 2, 3, 4))).toBe(
			'Rome (restored 2026-01-02 03:04)'
		);
	});
});

describe('pdf document', () => {
	it('lists each event with title, date, duration, tags, summary, and description', () => {
		const event = makeEvent({
			title: 'Reign',
			date: year(10),
			duration: { amount: 5, unit: 'years' },
			tags: ['rulers', 'rome'],
			summary: 'Short',
			description: '# Heading\n**Bold** and [link](http://x) ![img](y.png) `code` _it_'
		});
		const pdf = buildPdfDocument(timeline, [event], { key: 'date', direction: 'asc' });
		const entry = pdf.content[2] as { stack: { text: string }[] };
		expect(entry.stack.map((s) => s.text)).toEqual([
			'Reign',
			'10 AD · 5 years',
			'Tags: rulers, rome',
			'Short',
			'Heading\nBold and link img code it'
		]);
		expect(pdf.info.title).toBe('History');
	});

	it('omits empty optional fields', () => {
		const pdf = buildPdfDocument(timeline, [makeEvent()], { key: 'title', direction: 'desc' });
		expect((pdf.content[2] as { stack: unknown[] }).stack).toHaveLength(2);
		expect((pdf.content[1] as { text: string }).text).toContain('sorted by title, Z–A');
	});

	it('says so when there are no events', () => {
		const pdf = buildPdfDocument(timeline, [], { key: 'date', direction: 'desc' });
		expect(pdf.content[2]).toEqual({ text: 'No events.', style: 'body' });
	});

	it('strips markdown', () => {
		expect(markdownToPlainText('  __bold__ *it*  ')).toBe('bold it');
	});
});

describe('schemas', () => {
	it('deduplicates tags and trims the title', () => {
		const parsed = eventInputSchema.parse(eventInput({ title: '  Hi ', tags: ['a', 'a', 'b'] }));
		expect(parsed.title).toBe('Hi');
		expect(parsed.tags).toEqual(['a', 'b']);
	});

	it('rejects invalid dates through the date validator', () => {
		const parsed = eventInputSchema.safeParse(
			eventInput({ date: { year: 2023, month: 2, day: 30, precision: 'day' } })
		);
		expect(parsed.success).toBe(false);
		expect(!parsed.success && describeZodError(parsed.error)).toContain('date: Day must be');
	});

	it('describes errors without a path', () => {
		const parsed = eventInputSchema.safeParse(null);
		expect(!parsed.success && describeZodError(parsed.error)).not.toContain(': :');
	});
});
