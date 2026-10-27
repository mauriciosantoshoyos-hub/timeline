import { describe, expect, it } from 'vitest';
import { draggedDate } from '../../src/lib/domain/drag';
import { inView, type PlacedEvent } from '../../src/lib/domain/layout';
import { day, makeEvent, year } from '../builders';

const range = { start: year(0), end: year(10) };

describe('dragging', () => {
	it('moves a year-only event by whole years', () => {
		expect(draggedDate(makeEvent({ date: year(5) }), 800, range)).toEqual(year(7));
	});

	it('moves a day-precision event by days', () => {
		expect(draggedDate(makeEvent({ date: day(5, 1, 1) }), 3.4, range)).toEqual(day(5, 1, 4));
	});

	it('stops at the timeline edges, including the end of a duration', () => {
		expect(draggedDate(makeEvent({ date: year(5) }), -3000, range)).toBeNull();
		const long = makeEvent({ date: year(5), duration: { amount: 5, unit: 'years' } });
		expect(draggedDate(long, 0, range)).toEqual(year(5));
		expect(draggedDate(long, 400, range)).toBeNull();
	});
});

describe('inView', () => {
	const placed = (left: number, right: number) => ({ left, right }) as PlacedEvent;

	it('keeps events overlapping the visible width plus margin', () => {
		const items = [
			placed(-200, -60),
			placed(-80, -40),
			placed(500, 600),
			placed(1040, 1100),
			placed(1060, 1100)
		];
		expect(inView(items, 1000)).toEqual([items[1], items[2], items[3]]);
	});
});
