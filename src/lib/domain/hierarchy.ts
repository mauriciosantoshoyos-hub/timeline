import { formatDate } from './dateFormat';
import { isDatedWithin, type Attribute, type TimelineEvent } from './model';
import { err, ok, type Result } from './result';

/** Levels in total: a top event, its sub-events, and their sub-events. */
export const MAX_DEPTH = 3;

type Linked = Pick<TimelineEvent, 'id' | 'title' | 'attributes'>;

const isParentAttribute = (a: Attribute): boolean => a.type === 'parent_event';

/** The id of an event's Parent Event, or null for a top-level event. */
export const parentIdOf = (event: Pick<TimelineEvent, 'attributes'>): string | null =>
	event.attributes.find(isParentAttribute)?.value ?? null;

const parentMap = (events: readonly Linked[]): Map<string, string> =>
	new Map(
		events.flatMap((e) => {
			const parent = parentIdOf(e);
			return parent === null ? [] : [[e.id, parent] as const];
		})
	);

type Chain = { readonly length: number; readonly cycle: boolean };

/** Walks up from an event: how many levels it sits at, and whether the walk loops. */
const chainOf = (id: string, parents: ReadonlyMap<string, string>): Chain => {
	const seen = new Set<string>();
	let current: string | undefined = id;
	while (current !== undefined) {
		if (seen.has(current)) return { length: seen.size, cycle: true };
		seen.add(current);
		current = parents.get(current);
	}
	return { length: seen.size, cycle: false };
};

/** The level an event sits at: 1 for a top-level event. */
export const depthOf = (id: string, events: readonly Linked[]): number =>
	chainOf(id, parentMap(events)).length;

const checkParentAttributes = (events: readonly Linked[]): Result<true> => {
	const ids = new Set(events.map((e) => e.id));
	for (const event of events) {
		const parents = event.attributes.filter(isParentAttribute);
		if (parents.length > 1)
			return err(`"${event.title}" has more than one Parent Event. Remove the extra one.`);
		if (parents.length && (parents[0].value === event.id || !ids.has(parents[0].value)))
			return err(
				`The Parent Event of "${event.title}" must be another event in this timeline. Choose one from the list.`
			);
	}
	return ok(true);
};

/**
 * Every Parent Event points to another event in the same set, no event is its own ancestor,
 * and nothing sits deeper than MAX_DEPTH levels.
 */
export const validateHierarchy = (events: readonly Linked[]): Result<true> => {
	const attributes = checkParentAttributes(events);
	if (!attributes.ok) return attributes;
	const parents = parentMap(events);
	// Every Parent Event was just checked to exist, so each parent has a title here.
	const titles = new Map(events.map((e) => [e.id, e.title]));
	for (const event of events) {
		const chain = chainOf(event.id, parents);
		if (chain.cycle)
			return err(
				`"${event.title}" can't be a sub-event of its own sub-event. Choose a different Parent Event.`
			);
		if (chain.length > MAX_DEPTH)
			return err(
				`Sub-events can only go ${MAX_DEPTH} levels deep. "${event.title}" would be at level ${chain.length} under "${titles.get(parents.get(event.id) as string)}"; choose a higher-level Parent Event.`
			);
	}
	return ok(true);
};

/** Direct sub-events of an event. */
export const childrenOf = <E extends Linked>(events: readonly E[], id: string): E[] =>
	events.filter((e) => parentIdOf(e) === id);

export type OutlineEntry<E> = { readonly event: E; readonly level: number };

/**
 * Orders events as an outline: each event followed by its sub-events, one level deeper,
 * keeping the given order among siblings. A sub-event whose parent is not in `events` is listed
 * at the top level.
 */
export const outlineOf = <E extends Linked>(events: readonly E[]): OutlineEntry<E>[] => {
	const ids = new Set(events.map((e) => e.id));
	const shownParent = (e: E) => {
		const parent = parentIdOf(e);
		return parent !== null && ids.has(parent) ? parent : null;
	};
	const children = Map.groupBy(events, shownParent);
	const listed = new Set<string>();
	const outline: OutlineEntry<E>[] = [];
	const add = (event: E, level: number) => {
		if (listed.has(event.id)) return;
		listed.add(event.id);
		outline.push({ event, level });
		for (const child of children.get(event.id) ?? []) add(child, level + 1);
	};
	for (const root of children.get(null) ?? []) add(root, 1);
	// Only a Parent Event loop leaves events unlisted; saves reject loops, but list them anyway.
	for (const event of events) add(event, 1);
	return outline;
};

/** True when a new sub-event of `id` would still be within MAX_DEPTH levels. */
export const canHaveChildren = (id: string, events: readonly Linked[]): boolean =>
	depthOf(id, events) < MAX_DEPTH;

const withParent = <E extends Linked>(event: E, parentId: string, newId: () => string): E => ({
	...event,
	attributes: [
		...event.attributes.filter((a) => !isParentAttribute(a)),
		{ id: newId(), type: 'parent_event', label: '', value: parentId }
	]
});

/** Events that could become this event's Parent Event without breaking the hierarchy rules. */
export const parentCandidates = <E extends Linked>(events: readonly E[], event: E): E[] =>
	events.filter(
		(candidate) =>
			candidate.id !== event.id &&
			validateHierarchy(
				events.map((e) => (e.id === event.id ? withParent(e, candidate.id, () => 'candidate') : e))
			).ok
	);

const pointsInto = (attribute: Attribute, ids: ReadonlySet<string>): boolean =>
	isParentAttribute(attribute) && ids.has(attribute.value);

/** Sub-events of deleted events lose their Parent Event. Returns only the events that changed. */
export const detachChildrenOf = (
	events: readonly TimelineEvent[],
	deletedIds: ReadonlySet<string>
): TimelineEvent[] =>
	events
		.filter((e) => !deletedIds.has(e.id) && e.attributes.some((a) => pointsInto(a, deletedIds)))
		.map((e) => ({ ...e, attributes: e.attributes.filter((a) => !pointsInto(a, deletedIds)) }));

/** How many events outside `targetIds` have one of them as their Parent Event. */
export const countChildrenOf = (
	events: readonly TimelineEvent[],
	targetIds: ReadonlySet<string>
): number =>
	events.filter((e) => !targetIds.has(e.id) && e.attributes.some((a) => pointsInto(a, targetIds)))
		.length;

type Dated = Pick<TimelineEvent, 'start' | 'end'>;

/** A notice when a sub-event's dates fall outside its parent's; saving is still allowed. */
export const outsideParentWarning = (event: Dated, parent: Dated & { title: string }) =>
	isDatedWithin(event, parent)
		? null
		: `This sub-event falls outside its Parent Event "${parent.title}" (${formatDate(parent.start)} – ${formatDate(parent.end)}).`;
