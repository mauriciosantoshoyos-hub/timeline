import { describe, expect, it } from 'vitest';
import { civilToDays } from '../../src/lib/domain/dates';
import {
	eventSpan,
	eventUploads,
	isDatedWithin,
	isMoment,
	isUploadRef,
	timelineSpan,
	toUploadRef,
	uploadName
} from '../../src/lib/domain/model';
import {
	eventsOutsideRange,
	isEventInRange,
	validateEventDates,
	validateEventInRange,
	validateTimelineRange
} from '../../src/lib/domain/rules';
import { day, makeEvent, makeTimeline, month, year } from '../builders';

describe('model helpers', () => {
	it('treats an event whose start and end are the same as a single moment', () => {
		expect(isMoment(makeEvent())).toBe(true);
		expect(isMoment(makeEvent({ start: year(100), end: year(101) }))).toBe(false);
		expect(isMoment(makeEvent({ start: year(100), end: month(100, 1) }))).toBe(false);
	});

	it('gives a single moment no length', () => {
		const span = eventSpan(makeEvent({ start: day(2000, 1, 1) }));
		expect(span.endDay).toBe(span.startDay);
	});

	it('spans an event through the whole of its end period', () => {
		expect(eventSpan(makeEvent({ start: year(1914), end: year(1918) }))).toEqual({
			startDay: civilToDays(1914, 1, 1),
			endDay: civilToDays(1919, 1, 1)
		});
		expect(eventSpan(makeEvent({ start: day(2000, 1, 1), end: day(2000, 1, 2) })).endDay).toBe(
			civilToDays(2000, 1, 3)
		);
	});

	it('spans a timeline from the start of its first period to the end of its last', () => {
		expect(timelineSpan(makeTimeline({ start: year(0), end: year(1) }))).toEqual({
			startDay: civilToDays(0, 1, 1),
			endDay: civilToDays(1, 12, 31)
		});
	});

	it('checks date containment inclusively', () => {
		const outer = { start: year(1), end: year(5) };
		expect(isDatedWithin({ start: day(1, 1, 1), end: day(5, 12, 31) }, outer)).toBe(true);
		expect(isDatedWithin({ start: day(0, 12, 31), end: year(5) }, outer)).toBe(false);
		expect(isDatedWithin({ start: year(1), end: day(6, 1, 1) }, outer)).toBe(false);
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

describe('event dates', () => {
	it('accepts an end equal to the start', () => {
		expect(validateEventDates({ start: day(5, 3, 1), end: day(5, 3, 1) }).ok).toBe(true);
	});

	it('rejects an end before the start', () => {
		expect(validateEventDates({ start: year(5), end: year(4) })).toEqual({
			ok: false,
			error: 'The end date must be on or after the start date.'
		});
		expect(validateEventDates({ start: day(5, 3, 2), end: day(5, 3, 1) }).ok).toBe(false);
	});

	it('accepts an end inside the start period at a finer precision', () => {
		expect(validateEventDates({ start: year(5), end: day(5, 1, 1) }).ok).toBe(true);
		expect(validateEventDates({ start: month(5, 6), end: year(5) }).ok).toBe(true);
	});

	it('crosses the 1 BC ↔ 1 AD boundary', () => {
		expect(validateEventDates({ start: year(0), end: year(1) }).ok).toBe(true);
		expect(validateEventDates({ start: year(1), end: year(0) }).ok).toBe(false);
	});
});

describe('event range rule', () => {
	const timeline = makeTimeline({ start: year(0), end: year(10) });

	it('accepts events starting and ending inside the timeline', () => {
		expect(isEventInRange(makeEvent({ start: year(0) }), timeline)).toBe(true);
		expect(isEventInRange(makeEvent({ start: day(10, 12, 31) }), timeline)).toBe(true);
	});

	it('rejects an event whose end is past the timeline end', () => {
		const event = makeEvent({ start: year(9), end: year(11) });
		const result = validateEventInRange(event, timeline);
		expect(result.ok).toBe(false);
		expect(!result.ok && result.error).toContain('1 BC – 10 AD');
	});

	it('accepts an event ending exactly on the last day', () => {
		const event = makeEvent({ start: day(10, 12, 30), end: day(10, 12, 31) });
		expect(validateEventInRange(event, timeline)).toEqual({ ok: true, value: true });
	});

	it('lists events that fall outside a shrunk range', () => {
		const events = [makeEvent({ id: 'a', start: year(1) }), makeEvent({ id: 'b', start: year(8) })];
		expect(eventsOutsideRange(events, { start: year(0), end: year(5) }).map((e) => e.id)).toEqual([
			'b'
		]);
	});

	it('lists an event that starts inside but ends after a shrunk range', () => {
		const events = [makeEvent({ id: 'a', start: year(4), end: year(6) })];
		expect(eventsOutsideRange(events, { start: year(0), end: year(5) })).toHaveLength(1);
	});
});
