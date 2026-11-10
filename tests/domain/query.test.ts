import { describe, expect, it } from 'vitest';
import {
	applyFilter,
	collectTags,
	matchesSearch,
	matchesTags,
	sortEvents
} from '../../src/lib/domain/query';
import { makeEvent, year } from '../builders';

describe('search', () => {
	const event = makeEvent({
		title: 'Battle of Hastings',
		summary: 'Norman conquest',
		description: 'William **defeats** Harold',
		attributes: [
			{ id: '1', type: 'text', label: 'Location', value: 'Sussex' },
			{ id: '2', type: 'url', label: 'Link', value: 'https://wiki/zebra' }
		]
	});

	it('matches title, summary, description, and text attributes case-insensitively', () => {
		expect(
			['hastings', 'NORMAN', 'defeats', 'sussex', 'location'].every((q) => matchesSearch(event, q))
		).toBe(true);
	});

	it('does not match URL attributes', () => {
		expect(matchesSearch(event, 'zebra')).toBe(false);
	});

	it('matches everything for an empty query', () => {
		expect(matchesSearch(event, '   ')).toBe(true);
	});
});

describe('tag filter', () => {
	it('matches events with ANY selected tag', () => {
		const event = makeEvent({ tags: ['war', 'europe'] });
		expect(matchesTags(event, ['asia', 'war'])).toBe(true);
		expect(matchesTags(event, ['asia'])).toBe(false);
		expect(matchesTags(event, [])).toBe(true);
	});

	it('collects sorted unique tags', () => {
		expect(collectTags([makeEvent({ tags: ['b', 'a'] }), makeEvent({ tags: ['a', 'c'] })])).toEqual(
			['a', 'b', 'c']
		);
	});

	it('combines search and tags', () => {
		const events = [
			makeEvent({ id: '1', title: 'Rome', tags: ['empire'] }),
			makeEvent({ id: '2', title: 'Rome falls', tags: ['war'] }),
			makeEvent({ id: '3', title: 'Athens', tags: ['war'] })
		];
		expect(applyFilter(events, { query: 'rome', tags: ['war'] }).map((e) => e.id)).toEqual(['2']);
	});

	it('returns nothing for an empty timeline', () => {
		expect(applyFilter([], { query: 'x', tags: [] })).toEqual([]);
		expect(collectTags([])).toEqual([]);
	});
});

describe('sorting', () => {
	const events = [
		makeEvent({ id: '1', title: 'beta', start: year(5) }),
		makeEvent({ id: '2', title: 'Alpha', start: year(-5) }),
		makeEvent({ id: '3', title: 'gamma', start: year(5) })
	];

	it('sorts by date, breaking ties by title', () => {
		expect(sortEvents(events, { key: 'date', direction: 'asc' }).map((e) => e.id)).toEqual([
			'2',
			'1',
			'3'
		]);
		expect(sortEvents(events, { key: 'date', direction: 'desc' }).map((e) => e.id)).toEqual([
			'3',
			'1',
			'2'
		]);
	});

	it('sorts by title ignoring case', () => {
		expect(sortEvents(events, { key: 'title', direction: 'asc' }).map((e) => e.id)).toEqual([
			'2',
			'1',
			'3'
		]);
		expect(sortEvents(events, { key: 'title', direction: 'desc' }).map((e) => e.id)).toEqual([
			'3',
			'1',
			'2'
		]);
	});

	it('does not mutate its input', () => {
		sortEvents(events, { key: 'title', direction: 'desc' });
		expect(events.map((e) => e.id)).toEqual(['1', '2', '3']);
	});
});
