import { describe, expect, it } from 'vitest';
import { civilToDays } from '../../src/lib/domain/dates';
import {
	eventSpan,
	eventUploads,
	hasDuration,
	isUploadRef,
	isWithin,
	timelineSpan,
	toUploadRef,
	uploadName
} from '../../src/lib/domain/model';
import {
	countLinksTo,
	eventsOutsideRange,
	isEventInRange,
	removeLinksTo,
	validateEventInRange,
	validateEventLinks,
	validateTimelineRange
} from '../../src/lib/domain/rules';
import { day, makeEvent, makeTimeline, year } from '../builders';

const link = (id: string, target: string, label = 'see') => ({
	id,
	type: 'event_link' as const,
	label,
	value: target
});

describe('model helpers', () => {
	it('treats a zero or missing duration as a point event', () => {
		expect(hasDuration(makeEvent())).toBe(false);
		expect(hasDuration(makeEvent({ duration: { amount: 0, unit: 'days' } }))).toBe(false);
		expect(hasDuration(makeEvent({ duration: { amount: 2, unit: 'days' } }))).toBe(true);
	});

	it('spans a point event over a single day', () => {
		const span = eventSpan(makeEvent({ date: day(2000, 1, 1) }));
		expect(span.endDay).toBe(span.startDay);
	});

	it('spans a timeline from the start of its first period to the end of its last', () => {
		expect(timelineSpan(makeTimeline({ start: year(0), end: year(1) }))).toEqual({
			startDay: civilToDays(0, 1, 1),
			endDay: civilToDays(1, 12, 31)
		});
	});

	it('checks range containment inclusively', () => {
		expect(isWithin({ startDay: 1, endDay: 5 }, { startDay: 1, endDay: 5 })).toBe(true);
		expect(isWithin({ startDay: 0, endDay: 5 }, { startDay: 1, endDay: 5 })).toBe(false);
	});

	it('encodes and decodes upload references', () => {
		expect(toUploadRef('a.png')).toBe('upload:a.png');
		expect(isUploadRef('upload:a.png')).toBe(true);
		expect(isUploadRef('https://x')).toBe(false);
		expect(uploadName('upload:a.png')).toBe('a.png');
		const event = makeEvent({
			attributes: [
				{ id: '1', type: 'image', label: '', value: 'upload:a.png' },
				{ id: '2', type: 'image', label: '', value: 'https://x/y.png' }
			]
		});
		expect(eventUploads(event)).toEqual(['a.png']);
	});
});

describe('timeline range', () => {
	it('requires the start before the end', () => {
		expect(validateTimelineRange({ start: year(5), end: year(1) }).ok).toBe(false);
		expect(validateTimelineRange({ start: year(5), end: year(5) }).ok).toBe(false);
		expect(validateTimelineRange({ start: year(-19999), end: year(3000) }).ok).toBe(true);
	});
});

describe('event range rule', () => {
	const timeline = makeTimeline({ start: year(0), end: year(10) });

	it('accepts events starting and ending inside the timeline', () => {
		expect(isEventInRange(makeEvent({ date: year(0) }), timeline)).toBe(true);
		expect(isEventInRange(makeEvent({ date: day(10, 12, 31) }), timeline)).toBe(true);
	});

	it('rejects an event whose duration ends past the timeline end', () => {
		const event = makeEvent({ date: year(9), duration: { amount: 2, unit: 'years' } });
		const result = validateEventInRange(event, timeline);
		expect(result.ok).toBe(false);
		expect(!result.ok && result.error).toContain('1 BC – 10 AD');
	});

	it('accepts an event ending exactly on the last day', () => {
		const event = makeEvent({ date: day(10, 12, 30), duration: { amount: 1, unit: 'days' } });
		expect(validateEventInRange(event, timeline)).toEqual({ ok: true, value: true });
	});

	it('lists events that fall outside a shrunk range', () => {
		const events = [makeEvent({ id: 'a', date: year(1) }), makeEvent({ id: 'b', date: year(8) })];
		expect(eventsOutsideRange(events, { start: year(0), end: year(5) }).map((e) => e.id)).toEqual([
			'b'
		]);
	});
});

describe('event links', () => {
	const ids = new Set(['a', 'b']);

	it('accepts links to other events in the same timeline', () => {
		expect(validateEventLinks('a', [link('l', 'b')], ids).ok).toBe(true);
	});

	it('rejects links to events in another timeline or to missing events', () => {
		const result = validateEventLinks('a', [link('l', 'other-timeline-event', 'Ref')], ids);
		expect(result).toEqual({
			ok: false,
			error:
				'The link "Ref" must point to another event in this timeline. Choose an event from the list.'
		});
	});

	it('rejects a link from an event to itself', () => {
		expect(validateEventLinks('a', [link('l', 'a', '')], ids)).toMatchObject({
			ok: false,
			error: expect.stringContaining('"untitled"')
		});
	});

	it('ignores attributes that are not event links', () => {
		const attrs = [{ id: 'x', type: 'url' as const, label: '', value: 'nope' }];
		expect(validateEventLinks('a', attrs, ids).ok).toBe(true);
	});

	it('removes links to deleted events and returns only changed events', () => {
		const events = [
			makeEvent({ id: 'a', attributes: [link('1', 'c'), link('2', 'b')] }),
			makeEvent({ id: 'b', attributes: [link('3', 'a')] }),
			makeEvent({ id: 'c', attributes: [link('4', 'a')] })
		];
		const changed = removeLinksTo(events, new Set(['c']));
		expect(changed).toHaveLength(1);
		expect(changed[0].attributes.map((a) => a.id)).toEqual(['2']);
		expect(events[0].attributes).toHaveLength(2);
	});

	it('counts links from other events', () => {
		const events = [
			makeEvent({ id: 'a', attributes: [link('1', 'c'), link('2', 'c')] }),
			makeEvent({ id: 'c', attributes: [link('3', 'c')] })
		];
		expect(countLinksTo(events, new Set(['c']))).toBe(2);
	});
});
