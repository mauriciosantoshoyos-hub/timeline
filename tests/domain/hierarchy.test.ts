import { describe, expect, it } from 'vitest';
import {
	canHaveChildren,
	childrenOf,
	countChildrenOf,
	depthOf,
	detachChildrenOf,
	MAX_DEPTH,
	outsideParentWarning,
	parentCandidates,
	parentIdOf,
	validateHierarchy
} from '../../src/lib/domain/hierarchy';
import { makeEvent, parentAttr, year } from '../builders';

const child = (id: string, parent: string, title = id) =>
	makeEvent({ id, title, attributes: [parentAttr(parent, `p-${id}`)] });

// top → mid → leaf: the deepest allowed chain.
const top = makeEvent({ id: 'top', title: 'Top' });
const mid = child('mid', 'top', 'Mid');
const leaf = child('leaf', 'mid', 'Leaf');

describe('event hierarchy', () => {
	it('reads the Parent Event, or null for a top-level event', () => {
		expect(parentIdOf(mid)).toBe('top');
		expect(parentIdOf(top)).toBeNull();
	});

	it('measures depth from the top level', () => {
		const events = [top, mid, leaf];
		expect([depthOf('top', events), depthOf('mid', events), depthOf('leaf', events)]).toEqual([
			1, 2, 3
		]);
	});

	it(`accepts a chain ${MAX_DEPTH} levels deep`, () => {
		expect(validateHierarchy([top, mid, leaf])).toEqual({ ok: true, value: true });
	});

	it('rejects a fourth level and explains which parent to pick instead', () => {
		const result = validateHierarchy([top, mid, leaf, child('deep', 'leaf', 'Deep')]);
		expect(result).toEqual({
			ok: false,
			error:
				'Sub-events can only go 3 levels deep. "Deep" would be at level 4 under "Leaf"; choose a higher-level Parent Event.'
		});
	});

	it('rejects an event that is its own parent', () => {
		const result = validateHierarchy([child('a', 'a', 'A')]);
		expect(!result.ok && result.error).toContain('must be another event in this timeline');
	});

	it('rejects a Parent Event in another timeline or missing', () => {
		const result = validateHierarchy([child('a', 'elsewhere', 'A')]);
		expect(result).toEqual({
			ok: false,
			error:
				'The Parent Event of "A" must be another event in this timeline. Choose one from the list.'
		});
	});

	it('rejects a loop', () => {
		const result = validateHierarchy([child('a', 'b', 'A'), child('b', 'a', 'B')]);
		expect(!result.ok && result.error).toContain("can't be a sub-event of its own sub-event");
	});

	it('rejects more than one Parent Event on an event', () => {
		const twice = makeEvent({
			id: 'x',
			title: 'X',
			attributes: [parentAttr('top', '1'), parentAttr('top', '2')]
		});
		expect(validateHierarchy([top, twice])).toEqual({
			ok: false,
			error: '"X" has more than one Parent Event. Remove the extra one.'
		});
	});

	it('accepts an empty timeline', () => {
		expect(validateHierarchy([]).ok).toBe(true);
	});

	it('lists direct sub-events only', () => {
		expect(childrenOf([top, mid, leaf], 'top').map((e) => e.id)).toEqual(['mid']);
	});

	it('allows sub-events only above the deepest level', () => {
		const events = [top, mid, leaf];
		expect(canHaveChildren('mid', events)).toBe(true);
		expect(canHaveChildren('leaf', events)).toBe(false);
	});

	it('offers as parents only events that keep the hierarchy valid', () => {
		const other = makeEvent({ id: 'other' });
		const events = [top, mid, leaf, other];
		expect(parentCandidates(events, other).map((e) => e.id)).toEqual(['top', 'mid']);
		// "top" can't go under its own descendants, and nothing else would stay 3 levels deep.
		expect(parentCandidates(events, top).map((e) => e.id)).toEqual([]);
		// Moving "mid" (which has a sub-event) under "other" keeps "leaf" at level 3.
		expect(parentCandidates(events, mid).map((e) => e.id)).toEqual(['top', 'other']);
	});

	it('detaches sub-events of deleted events and returns only those that changed', () => {
		const changed = detachChildrenOf([top, mid, leaf], new Set(['top']));
		expect(changed).toEqual([{ ...mid, attributes: [] }]);
	});

	it('does not count or detach sub-events that are deleted too', () => {
		const events = [top, mid, leaf];
		expect(detachChildrenOf(events, new Set(['top', 'mid']))).toEqual([
			{ ...leaf, attributes: [] }
		]);
		expect(countChildrenOf(events, new Set(['top', 'mid']))).toBe(1);
		expect(countChildrenOf(events, new Set(['leaf']))).toBe(0);
	});

	it('warns when a sub-event falls outside its parent, without blocking', () => {
		const parent = { title: 'War', start: year(1914), end: year(1918) };
		expect(outsideParentWarning({ start: year(1915), end: year(1918) }, parent)).toBeNull();
		expect(outsideParentWarning({ start: year(1913), end: year(1914) }, parent)).toBe(
			'This sub-event falls outside its Parent Event "War" (1914 AD – 1918 AD).'
		);
	});
});
