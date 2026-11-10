import { describe, expect, it } from 'vitest';
import {
	chooseParents,
	describeDroppedLink,
	legacyEnd,
	upgradeAttributes,
	type LegacyAttribute
} from '../../src/lib/domain/legacy';
import { day, month, year } from '../builders';

const link = (id: string, target: string): LegacyAttribute => ({
	id,
	type: 'event_link',
	label: 'see',
	value: target
});

describe('legacy end dates', () => {
	it('keeps a point event as a single moment', () => {
		expect(legacyEnd(year(5), null)).toEqual(year(5));
		expect(legacyEnd(year(5), { amount: 0, unit: 'years' })).toEqual(year(5));
	});

	it('ends on the last period before the duration runs out', () => {
		expect(legacyEnd(year(1914), { amount: 4, unit: 'years' })).toEqual(year(1917));
		expect(legacyEnd(day(2000, 1, 1), { amount: 3, unit: 'days' })).toEqual(day(2000, 1, 3));
	});

	it('uses the finer precision of the date and the duration unit', () => {
		expect(legacyEnd(year(10), { amount: 3, unit: 'months' })).toEqual(month(10, 3));
		expect(legacyEnd(day(10, 1, 15), { amount: 1, unit: 'months' })).toEqual(day(10, 2, 14));
	});

	it('crosses the 1 BC ↔ 1 AD boundary', () => {
		expect(legacyEnd(year(-1), { amount: 2, unit: 'years' })).toEqual(year(0));
	});

	it('handles a leap day', () => {
		expect(legacyEnd(day(2024, 2, 29), { amount: 1, unit: 'years' })).toEqual(day(2025, 2, 27));
	});
});

describe('legacy links', () => {
	it('turns each event’s first link into its Parent Event and drops the rest', () => {
		const { parents, dropped } = chooseParents([
			{ id: 'a', title: 'A', links: [link('1', 'b'), link('2', 'c')] },
			{ id: 'b', title: 'B', links: [] },
			{ id: 'c', title: 'C', links: [] }
		]);
		expect([...parents.entries()]).toEqual([['a', link('1', 'b')]]);
		expect(dropped).toEqual([
			{ from: 'A', to: 'C', reason: 'an event can have only one Parent Event' }
		]);
	});

	it('drops a first link that would make a loop', () => {
		const { parents, dropped } = chooseParents([
			{ id: 'a', title: 'A', links: [link('1', 'b')] },
			{ id: 'b', title: 'B', links: [link('2', 'a')] }
		]);
		expect([...parents.keys()]).toEqual(['a']);
		expect(dropped.map(describeDroppedLink)).toEqual([
			'Removed the link from "B" to "A": it would break the sub-event rules (a loop, a missing event, or more than 3 levels).'
		]);
	});

	it('drops a link to a missing event and one that would go deeper than 3 levels', () => {
		const { parents, dropped } = chooseParents([
			{ id: 'a', title: 'A', links: [link('1', 'gone')] },
			{ id: 'b', title: 'B', links: [link('2', 'c')] },
			{ id: 'c', title: 'C', links: [link('3', 'd')] },
			{ id: 'd', title: 'D', links: [link('4', 'e')] },
			{ id: 'e', title: 'E', links: [] }
		]);
		expect([...parents.keys()]).toEqual(['b', 'c']);
		expect(dropped.map((d) => [d.from, d.to])).toEqual([
			['A', 'a missing event'],
			['D', 'E']
		]);
	});

	it('converts the chosen link and removes other links, keeping other attributes', () => {
		const note = { id: 'n', type: 'text', label: '', value: 'hi' };
		expect(upgradeAttributes([note, link('1', 'b'), link('2', 'c')], link('1', 'b'))).toEqual([
			note,
			{ ...link('1', 'b'), type: 'parent_event' }
		]);
		expect(upgradeAttributes([link('2', 'c')], undefined)).toEqual([]);
	});
});
