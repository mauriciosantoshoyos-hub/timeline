import { describe, expect, it } from 'vitest';
import { civilToDays } from '../../src/lib/domain/dates';
import {
	inView,
	LABEL_GAP,
	layoutEvents,
	LINK_ICON_WIDTH,
	MARKER_SIZE,
	rowCount,
	type PlacedEvent
} from '../../src/lib/domain/layout';
import {
	approxStepDays,
	chooseStep,
	stepPrecision,
	tickLabel,
	ticks
} from '../../src/lib/domain/ticks';
import {
	clampViewport,
	dayToX,
	fitRange,
	MIN_VISIBLE_DAYS,
	panBy,
	unionRange,
	xToDay,
	zoomAt,
	type Viewport
} from '../../src/lib/domain/viewport';
import { day, makeEvent, month, parentAttr, year } from '../builders';

const bounds = { startDay: 0, endDay: 10000 };
const view: Viewport = { startDay: 1000, endDay: 2000, width: 1000 };

describe('viewport', () => {
	it('maps days to pixels and back', () => {
		expect(dayToX(view, 1500)).toBe(500);
		expect(xToDay(view, 250)).toBe(1250);
	});

	it('zooms in around the anchor point', () => {
		const zoomed = zoomAt(view, 2, 500, bounds);
		expect(zoomed).toEqual({ startDay: 1250, endDay: 1750, width: 1000 });
	});

	it('cannot zoom in below the minimum span or out past the bounds', () => {
		expect(zoomAt(view, 1e9, 500, bounds).endDay - zoomAt(view, 1e9, 500, bounds).startDay).toBe(
			MIN_VISIBLE_DAYS
		);
		expect(zoomAt(view, 1e-9, 500, bounds)).toEqual({ ...bounds, width: 1000 });
	});

	it('pans backwards in time when dragging right', () => {
		expect(panBy(view, 100, bounds)).toEqual({ startDay: 900, endDay: 1900, width: 1000 });
	});

	it('cannot pan past the timeline start or end', () => {
		expect(panBy(view, 1e6, bounds).startDay).toBe(0);
		expect(panBy(view, -1e6, bounds).endDay).toBe(10000);
	});

	it('clamps a viewport larger than the bounds to the bounds', () => {
		expect(clampViewport({ startDay: -5, endDay: 50000, width: 10 }, bounds)).toEqual({
			...bounds,
			width: 10
		});
	});

	it('fits a range with padding', () => {
		const fit = fitRange({ startDay: 1000, endDay: 2000 }, 800, bounds);
		expect(fit.startDay).toBe(950);
		expect(fit.endDay).toBe(2050);
	});

	it('fits a single point to at least the minimum span', () => {
		const fit = fitRange({ startDay: 500, endDay: 500 }, 800, bounds);
		expect(fit.endDay - fit.startDay).toBeCloseTo(MIN_VISIBLE_DAYS * 1.1);
	});

	it('unions spans and returns null for none', () => {
		expect(
			unionRange([
				{ startDay: 5, endDay: 6 },
				{ startDay: 1, endDay: 3 }
			])
		).toEqual({ startDay: 1, endDay: 6 });
		expect(unionRange([])).toBeNull();
	});
});

describe('ticks', () => {
	const span = (days: number): Viewport => ({ startDay: 0, endDay: days, width: 1000 });

	it('chooses steps from days up to millennia as the view zooms out', () => {
		expect(chooseStep(span(10)).unit).toBe('day');
		expect(chooseStep(span(1000)).unit).toBe('month');
		expect(chooseStep(span(365 * 50)).unit).toBe('year');
		expect(chooseStep(span(365 * 300)).unit).toBe('decade');
		expect(chooseStep(span(365 * 3000)).unit).toBe('century');
		expect(chooseStep(span(365 * 23000)).unit).toBe('millennium');
	});

	it('falls back to the coarsest step for huge spans', () => {
		expect(chooseStep({ startDay: 0, endDay: 1e12, width: 100 })).toEqual({
			unit: 'millennium',
			count: 5
		});
	});

	it('maps steps to date precisions', () => {
		expect(stepPrecision({ unit: 'day', count: 7 })).toBe('day');
		expect(stepPrecision({ unit: 'month', count: 1 })).toBe('month');
		expect(stepPrecision({ unit: 'century', count: 1 })).toBe('year');
		expect(approxStepDays({ unit: 'month', count: 1 })).toBeCloseTo(30.44, 1);
	});

	it('places year ticks on 1 January, labelled BC/AD across year 0', () => {
		const start = civilToDays(-3, 6, 1);
		const result = ticks({ startDay: start, endDay: civilToDays(3, 6, 1), width: 600 });
		expect(result.map((t) => t.label)).toEqual(['3 BC', '2 BC', '1 BC', '1 AD', '2 AD', '3 AD']);
		expect(result[0].day).toBe(civilToDays(-2, 1, 1));
	});

	it('places month ticks on the 1st of each month across a year boundary', () => {
		const result = ticks({
			startDay: civilToDays(0, 11, 15),
			endDay: civilToDays(1, 2, 15),
			width: 400
		});
		expect(result.map((t) => t.label)).toEqual(['Dec 1 BC', 'Jan 1 AD', 'Feb 1 AD']);
	});

	it('places day ticks and labels them with the full date', () => {
		const start = civilToDays(2024, 2, 27);
		const result = ticks({ startDay: start, endDay: start + 3, width: 400 });
		expect(result.map((t) => t.label)).toEqual([
			'27 Feb 2024 AD',
			'28 Feb 2024 AD',
			'29 Feb 2024 AD',
			'1 Mar 2024 AD'
		]);
	});

	it('puts century ticks on round BC and AD years', () => {
		const result = ticks({
			startDay: civilToDays(-752, 1, 1),
			endDay: civilToDays(476, 1, 1),
			width: 1200
		});
		expect(result.map((t) => t.label)).toEqual([
			'700 BC',
			'600 BC',
			'500 BC',
			'400 BC',
			'300 BC',
			'200 BC',
			'100 BC',
			'100 AD',
			'200 AD',
			'300 AD',
			'400 AD'
		]);
	});

	it('labels decade, century, and millennium ticks with the year', () => {
		expect(tickLabel(civilToDays(-999, 1, 1), { unit: 'millennium', count: 1 })).toBe('1000 BC');
	});

	it('spaces ticks at least the minimum distance apart', () => {
		const result = ticks({
			startDay: civilToDays(-19999, 1, 1),
			endDay: civilToDays(3000, 12, 31),
			width: 1200
		});
		const gaps = result.slice(1).map((t, i) => t.x - result[i].x);
		expect(Math.min(...gaps)).toBeGreaterThanOrEqual(80);
	});
});

describe('row layout', () => {
	const measure = (text: string) => text.length * 10;
	const v: Viewport = {
		startDay: civilToDays(0, 1, 1),
		endDay: civilToDays(100, 1, 1),
		width: 1000
	};

	it('puts non-overlapping events on the first row', () => {
		const placed = layoutEvents(
			[
				makeEvent({ id: 'a', title: 'A', start: year(1) }),
				makeEvent({ id: 'b', title: 'B', start: year(50) })
			],
			v,
			measure
		);
		expect(placed.map((p) => p.row)).toEqual([0, 0]);
		expect(rowCount(placed)).toBe(1);
	});

	it('stacks events whose labels overlap', () => {
		const placed = layoutEvents(
			[
				makeEvent({ id: 'a', title: 'A long title here', start: year(1) }),
				makeEvent({ id: 'b', title: 'B', start: year(5) }),
				makeEvent({ id: 'c', title: 'C', start: year(80) })
			],
			v,
			measure
		);
		expect(Object.fromEntries(placed.map((p) => [p.event.id, p.row]))).toEqual({
			a: 0,
			b: 1,
			c: 0
		});
	});

	it('stacks overlapping bars and gives them a width', () => {
		const placed = layoutEvents(
			[
				makeEvent({ id: 'a', title: '', start: year(10), end: year(39) }),
				makeEvent({ id: 'b', title: '', start: year(20), end: month(20, 12) })
			],
			v,
			measure
		);
		expect(placed.map((p) => p.row)).toEqual([0, 1]);
		expect(placed[0].barWidth).toBeCloseTo(300, 0);
		expect(placed[1].barWidth).toBe(MARKER_SIZE);
	});

	it('stacks identical events deterministically by id', () => {
		const same = { title: 'X', start: day(50, 1, 1) };
		const placed = layoutEvents(
			[makeEvent({ id: 'b', ...same }), makeEvent({ id: 'a', ...same })],
			v,
			measure
		);
		expect(placed.map((p) => [p.event.id, p.row])).toEqual([
			['a', 0],
			['b', 1]
		]);
	});

	it('draws labels near the right edge on the left of the marker and stacks by that extent', () => {
		const placed = layoutEvents(
			[
				makeEvent({ id: 'a', title: 'Long title', start: year(95) }),
				makeEvent({ id: 'b', title: 'B', start: year(90) })
			],
			v,
			measure
		);
		const a = placed.find((p) => p.event.id === 'a')!;
		expect(a.labelLeft).toBe(true);
		expect(a.right).toBeCloseTo(a.x + MARKER_SIZE / 2);
		expect(Object.fromEntries(placed.map((p) => [p.event.id, p.row]))).toEqual({ a: 0, b: 1 });
	});

	it('keeps the label on the right when there is no room on the left either', () => {
		const narrow = { ...v, width: 20 };
		const [p] = layoutEvents(
			[makeEvent({ title: 'Very long title', start: year(1) })],
			narrow,
			measure
		);
		expect(p.labelLeft).toBe(false);
	});

	it('draws a label inside a bar wide enough for it', () => {
		const [p] = layoutEvents(
			[makeEvent({ title: 'Era', start: year(10), end: year(39) })],
			v,
			measure
		);
		expect(p.labelInside).toBe(true);
		expect(p.left).toBeCloseTo(p.x);
		expect(p.right).toBeCloseTo(p.x + p.barWidth);
	});

	it('puts a label after a bar too short for it and reserves that space', () => {
		const title = 'A rather long title';
		const placed = layoutEvents(
			[
				makeEvent({ id: 'a', title, start: year(10), end: month(10, 12) }),
				makeEvent({ id: 'b', title: 'B', start: year(14) })
			],
			v,
			measure
		);
		const a = placed.find((p) => p.event.id === 'a')!;
		expect(a.labelInside).toBe(false);
		expect(a.right).toBeCloseTo(a.x + a.barWidth + LABEL_GAP + measure(title));
		expect(Object.fromEntries(placed.map((p) => [p.event.id, p.row]))).toEqual({ a: 0, b: 1 });
	});

	it('puts a sub-event just below its parent and marks it with a link icon', () => {
		const placed = layoutEvents(
			[
				makeEvent({ id: 'p', title: 'P', start: year(10) }),
				makeEvent({ id: 'other', title: 'O', start: year(50) }),
				makeEvent({ id: 'c', title: 'C', start: year(50), attributes: [parentAttr('p')] })
			],
			v,
			measure
		);
		const rows = Object.fromEntries(placed.map((p) => [p.event.id, p.row]));
		expect(rows).toEqual({ p: 0, c: 1, other: 0 });
		expect(placed.find((p) => p.event.id === 'c')!.isSubEvent).toBe(true);
		expect(placed.find((p) => p.event.id === 'p')!.isSubEvent).toBe(false);
	});

	it('moves a sub-event to the next free row when the row below its parent is taken', () => {
		const placed = layoutEvents(
			[
				makeEvent({ id: 'p', title: 'P', start: year(10) }),
				makeEvent({ id: 'c1', title: 'C1', start: year(20), attributes: [parentAttr('p', '1')] }),
				makeEvent({ id: 'c2', title: 'C2', start: year(20), attributes: [parentAttr('p', '2')] }),
				makeEvent({ id: 'g', title: 'G', start: year(20), attributes: [parentAttr('c1', '3')] })
			],
			v,
			measure
		);
		const rows = Object.fromEntries(placed.map((p) => [p.event.id, p.row]));
		expect(rows).toEqual({ p: 0, c1: 1, g: 2, c2: 3 });
	});

	it('reserves room for the link icon in a sub-event label', () => {
		const [, c] = layoutEvents(
			[
				makeEvent({ id: 'p', title: 'P', start: year(10) }),
				makeEvent({ id: 'c', title: 'Sub', start: year(10), attributes: [parentAttr('p')] })
			],
			v,
			measure
		);
		expect(c.right - c.x).toBeCloseTo(
			MARKER_SIZE / 2 + LABEL_GAP + LINK_ICON_WIDTH + measure('Sub')
		);
	});

	it('draws a sub-event as top-level when its parent is filtered out', () => {
		const [c] = layoutEvents(
			[makeEvent({ id: 'c', title: 'C', start: year(10), attributes: [parentAttr('hidden')] })],
			v,
			measure
		);
		expect([c.row, c.isSubEvent]).toEqual([0, false]);
	});

	it('still draws events caught in a Parent Event loop', () => {
		const placed = layoutEvents(
			[
				makeEvent({ id: 'a', title: 'A', start: year(10), attributes: [parentAttr('b')] }),
				makeEvent({ id: 'b', title: 'B', start: year(60), attributes: [parentAttr('a')] })
			],
			v,
			measure
		);
		expect(placed.map((p) => p.event.id).sort()).toEqual(['a', 'b']);
	});

	it('lays out an empty timeline', () => {
		expect(layoutEvents([], v, measure)).toEqual([]);
		expect(rowCount([])).toBe(0);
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
