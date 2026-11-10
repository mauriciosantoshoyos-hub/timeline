import { beforeEach, describe, expect, it } from 'vitest';
import { makeEventService } from '../../src/lib/services/events';
import { makeTimelineService } from '../../src/lib/services/timelines';
import {
	makeUploadService,
	removeUnusedUploads,
	storedUploadName,
	MAX_UPLOAD_BYTES
} from '../../src/lib/services/uploads';
import { eventInput, makeEvent, makeTimeline, parentAttr, year } from '../builders';
import { makeFakeClock, makeFakeFiles, makeFakeStore, makeSeqIds } from '../fakes';

const setup = () => {
	const store = makeFakeStore();
	const files = makeFakeFiles();
	const clock = makeFakeClock(1000);
	const newId = makeSeqIds();
	const deps = { store, files, clock, newId };
	return {
		store,
		files,
		clock,
		timelines: makeTimelineService(deps),
		events: makeEventService(deps)
	};
};

const link = (target: string) => parentAttr(target, `l-${target}`);

describe('timeline service', () => {
	let s: ReturnType<typeof setup>;
	beforeEach(() => {
		s = setup();
	});

	it('creates a timeline with timestamps from the clock', async () => {
		const result = await s.timelines.create({ name: ' Rome ', start: year(-753), end: year(476) });
		expect(result).toEqual({
			ok: true,
			value: {
				id: 'id1',
				name: 'Rome',
				start: year(-753),
				end: year(476),
				createdAt: 1000,
				updatedAt: 1000
			}
		});
		expect(await s.timelines.list()).toHaveLength(1);
	});

	it('rejects a start after the end and out-of-range dates', async () => {
		expect(await s.timelines.create({ name: 'x', start: year(10), end: year(1) })).toEqual({
			ok: false,
			error: { kind: 'invalid', message: 'The start date must come before the end date.' }
		});
		expect((await s.timelines.create({ name: 'x', start: year(-20000), end: year(1) })).ok).toBe(
			false
		);
		expect((await s.timelines.create(null)).ok).toBe(false);
	});

	it('gets a timeline or reports it missing', async () => {
		s.store.timelines.set('t', makeTimeline({ id: 't' }));
		expect((await s.timelines.get('t')).ok).toBe(true);
		expect(await s.timelines.get('nope')).toMatchObject({
			ok: false,
			error: { kind: 'not_found' }
		});
	});

	it('renames a timeline and bumps updatedAt', async () => {
		s.store.timelines.set('t', makeTimeline({ id: 't' }));
		s.clock.advance(5);
		const result = await s.timelines.update(
			't',
			{ name: 'New', start: year(-1000), end: year(2000) },
			false
		);
		expect(result).toMatchObject({
			ok: true,
			value: { status: 'saved', timeline: { name: 'New', updatedAt: 1005 } }
		});
	});

	it('asks for confirmation before shrinking past existing events, and changes nothing', async () => {
		s.store.timelines.set('t', makeTimeline({ id: 't' }));
		s.store.events.set('a', makeEvent({ id: 'a', timelineId: 't', start: year(100) }));
		s.store.events.set(
			'b',
			makeEvent({ id: 'b', timelineId: 't', title: 'Late', start: year(1900) })
		);
		s.store.events.set('c', makeEvent({ id: 'c', timelineId: 't', attributes: [link('b')] }));
		const result = await s.timelines.update(
			't',
			{ name: 'H', start: year(-1000), end: year(1000) },
			false
		);
		expect(result).toEqual({
			ok: true,
			value: {
				status: 'confirm',
				eventsToDelete: [{ id: 'b', title: 'Late' }],
				subEventsDetached: 1
			}
		});
		expect(s.store.events.size).toBe(3);
		expect(s.store.timelines.get('t')?.name).toBe('History');
	});

	it('deletes out-of-range events and unused uploads, keeping their sub-events as top-level events', async () => {
		s.store.timelines.set('t', makeTimeline({ id: 't' }));
		s.store.events.set(
			'b',
			makeEvent({
				id: 'b',
				timelineId: 't',
				start: year(1900),
				attributes: [{ id: 'f', type: 'image', label: '', value: 'upload:b.png' }]
			})
		);
		s.store.events.set('c', makeEvent({ id: 'c', timelineId: 't', attributes: [link('b')] }));
		await s.files.write('b.png', new Uint8Array([1]));
		const result = await s.timelines.update(
			't',
			{ name: 'H', start: year(-1000), end: year(1000) },
			true
		);
		expect(result).toMatchObject({ ok: true, value: { status: 'saved' } });
		expect([...s.store.events.keys()]).toEqual(['c']);
		expect(s.store.events.get('c')?.attributes).toEqual([]);
		expect(s.files.data.size).toBe(0);
	});

	it('validates updates and reports missing timelines', async () => {
		expect((await s.timelines.update('nope', {}, false)).ok).toBe(false);
		s.store.timelines.set('t', makeTimeline({ id: 't' }));
		expect((await s.timelines.update('t', { name: '' }, false)).ok).toBe(false);
	});

	it('deletes a timeline with its events and their uploads', async () => {
		s.store.timelines.set('t', makeTimeline({ id: 't' }));
		s.store.events.set(
			'a',
			makeEvent({
				id: 'a',
				timelineId: 't',
				attributes: [{ id: 'f', type: 'document', label: '', value: 'upload:a.pdf' }]
			})
		);
		await s.files.write('a.pdf', new Uint8Array([1]));
		expect(await s.timelines.remove('t')).toEqual({ ok: true, value: true });
		expect(s.store.events.size).toBe(0);
		expect(s.files.data.size).toBe(0);
		expect((await s.timelines.remove('t')).ok).toBe(false);
	});
});

describe('event service', () => {
	let s: ReturnType<typeof setup>;
	beforeEach(() => {
		s = setup();
		s.store.timelines.set('t', makeTimeline({ id: 't', start: year(0), end: year(100) }));
	});

	it('creates an event and bumps the timeline updatedAt', async () => {
		s.clock.advance(10);
		const result = await s.events.create('t', eventInput({ title: 'Founding', start: year(5) }));
		expect(result).toMatchObject({
			ok: true,
			value: { id: 'id1', timelineId: 't', title: 'Founding' }
		});
		expect(s.store.timelines.get('t')?.updatedAt).toBe(1010);
	});

	it('rejects an event outside the timeline or ending past it', async () => {
		expect((await s.events.create('t', eventInput({ start: year(200) }))).ok).toBe(false);
		const long = eventInput({ start: year(90), end: year(110) });
		expect(await s.events.create('t', long)).toMatchObject({
			ok: false,
			error: { kind: 'invalid' }
		});
		expect(s.store.events.size).toBe(0);
	});

	it('rejects an end before the start', async () => {
		const result = await s.events.create('t', eventInput({ start: year(5), end: year(4) }));
		expect(result).toEqual({
			ok: false,
			error: {
				kind: 'invalid',
				message: 'end: The end date must be on or after the start date.'
			}
		});
	});

	it('rejects a Parent Event in another timeline', async () => {
		s.store.timelines.set('other', makeTimeline({ id: 'other' }));
		s.store.events.set('x', makeEvent({ id: 'x', timelineId: 'other' }));
		const result = await s.events.create('t', eventInput({ attributes: [link('x')] }));
		expect(result).toMatchObject({
			ok: false,
			error: { message: expect.stringContaining('this timeline') }
		});
	});

	it('accepts a Parent Event in the same timeline', async () => {
		s.store.events.set('a', makeEvent({ id: 'a', timelineId: 't' }));
		expect((await s.events.create('t', eventInput({ attributes: [link('a')] }))).ok).toBe(true);
	});

	it('reports a missing timeline or invalid input on create', async () => {
		expect((await s.events.create('nope', eventInput())).ok).toBe(false);
		expect((await s.events.create('t', eventInput({ title: '' }))).ok).toBe(false);
	});

	it('updates an event and removes uploads it no longer uses', async () => {
		s.store.events.set(
			'a',
			makeEvent({
				id: 'a',
				timelineId: 't',
				attributes: [{ id: 'f', type: 'image', label: '', value: 'upload:old.png' }]
			})
		);
		await s.files.write('old.png', new Uint8Array([1]));
		const result = await s.events.update(
			'a',
			eventInput({ title: 'Renamed', timelineId: 'ignored' })
		);
		expect(result).toMatchObject({
			ok: true,
			value: { id: 'a', timelineId: 't', title: 'Renamed', attributes: [] }
		});
		expect(s.files.data.size).toBe(0);
	});

	it('keeps uploads when an update fails', async () => {
		s.store.events.set('a', makeEvent({ id: 'a', timelineId: 't' }));
		await s.files.write('orphan.png', new Uint8Array([1]));
		expect((await s.events.update('a', eventInput({ start: year(500) }))).ok).toBe(false);
		expect(s.files.data.size).toBe(1);
	});

	it('reports missing events and invalid input on update', async () => {
		expect((await s.events.update('nope', eventInput())).ok).toBe(false);
		s.store.events.set('a', makeEvent({ id: 'a', timelineId: 't' }));
		expect((await s.events.update('a', { title: 'x' })).ok).toBe(false);
	});

	it('rejects a sub-event deeper than 3 levels and a Parent Event loop', async () => {
		s.store.events.set('a', makeEvent({ id: 'a', timelineId: 't' }));
		s.store.events.set('b', makeEvent({ id: 'b', timelineId: 't', attributes: [link('a')] }));
		s.store.events.set('c', makeEvent({ id: 'c', timelineId: 't', attributes: [link('b')] }));
		const deep = await s.events.create('t', eventInput({ attributes: [link('c')] }));
		expect(deep).toMatchObject({
			ok: false,
			error: { message: expect.stringContaining('3 levels') }
		});
		const loop = await s.events.update('a', eventInput({ attributes: [link('c')] }));
		expect(loop).toMatchObject({
			ok: false,
			error: { message: expect.stringContaining('own sub-event') }
		});
	});

	it('saves a sub-event outside its parent’s dates', async () => {
		s.store.events.set('a', makeEvent({ id: 'a', timelineId: 't', start: year(10) }));
		const sub = eventInput({ start: year(50), attributes: [link('a')] });
		expect((await s.events.create('t', sub)).ok).toBe(true);
	});

	it('duplicates every field with new attribute ids, keeping the same Parent Event', async () => {
		s.store.events.set('a', makeEvent({ id: 'a', timelineId: 't', tags: ['x'] }));
		s.store.events.set('b', makeEvent({ id: 'b', timelineId: 't', attributes: [link('a')] }));
		const result = await s.events.duplicate('b');
		expect(result).toMatchObject({
			ok: true,
			value: { id: 'id2', attributes: [{ id: 'id1', value: 'a' }] }
		});
		expect(s.store.events.get('a')?.attributes).toEqual([]);
		expect((await s.events.duplicate('nope')).ok).toBe(false);
	});

	it('refuses to delete an event that has sub-events and explains what to do', async () => {
		s.store.events.set('a', makeEvent({ id: 'a', timelineId: 't' }));
		s.store.events.set('b', makeEvent({ id: 'b', timelineId: 't', attributes: [link('a')] }));
		s.store.events.set('c', makeEvent({ id: 'c', timelineId: 't', attributes: [link('a')] }));
		expect(await s.events.remove('a')).toEqual({
			ok: false,
			error: {
				kind: 'invalid',
				message:
					'This event has 2 sub-events. Delete them or give them a different Parent Event first.'
			}
		});
		expect(s.store.events.size).toBe(3);
	});

	it('deletes a sub-event, then its former parent', async () => {
		s.store.events.set('a', makeEvent({ id: 'a', timelineId: 't' }));
		s.store.events.set('b', makeEvent({ id: 'b', timelineId: 't', attributes: [link('a')] }));
		expect((await s.events.remove('a')).ok).toBe(false);
		expect(await s.events.remove('b')).toEqual({ ok: true, value: true });
		expect(await s.events.remove('a')).toEqual({ ok: true, value: true });
		expect((await s.events.remove('a')).ok).toBe(false);
	});

	it('lists events of a timeline', async () => {
		s.store.events.set('a', makeEvent({ id: 'a', timelineId: 't' }));
		expect(await s.events.list('t')).toMatchObject({ ok: true, value: [{ id: 'a' }] });
		expect((await s.events.list('nope')).ok).toBe(false);
	});
});

describe('upload service', () => {
	const files = makeFakeFiles();
	const uploads = makeUploadService({ files, newId: makeSeqIds('u') });

	it('stores a file under a new name that keeps the extension', async () => {
		expect(await uploads.upload(new Uint8Array([1, 2]), 'My Photo.PNG')).toEqual({
			ok: true,
			value: 'upload:u1.png'
		});
		expect(await uploads.read('u1.png')).toEqual({ ok: true, value: new Uint8Array([1, 2]) });
	});

	it('names files without a usable extension by id only', () => {
		expect(storedUploadName('x', 'README')).toBe('x');
		expect(storedUploadName('x', 'evil.<script>')).toBe('x');
	});

	it('rejects empty and oversized files', async () => {
		expect((await uploads.upload(new Uint8Array(), 'a.png')).ok).toBe(false);
		expect((await uploads.upload(new Uint8Array(MAX_UPLOAD_BYTES + 1), 'a.png')).ok).toBe(false);
	});

	it('refuses unsafe or unknown names', async () => {
		expect((await uploads.read('../secret')).ok).toBe(false);
		expect((await uploads.read('missing.png')).ok).toBe(false);
	});

	it('removes only files no attribute uses', async () => {
		const store = makeFakeStore();
		store.events.set(
			'a',
			makeEvent({ attributes: [{ id: 'f', type: 'image', label: '', value: 'upload:keep.png' }] })
		);
		const f = makeFakeFiles();
		await f.write('keep.png', new Uint8Array([1]));
		await f.write('drop.png', new Uint8Array([1]));
		expect(await removeUnusedUploads({ store, files: f })).toEqual(['drop.png']);
		expect([...f.data.keys()]).toEqual(['keep.png']);
	});
});
