import {
	addDuration,
	fromDayNumber,
	type Duration,
	type Precision,
	type TimelineDate
} from './dates';
import { validateHierarchy } from './hierarchy';
import type { Attribute } from './model';

/**
 * Data saved before events had an end date and a Parent Event stored a start date plus an
 * optional duration, and any number of "link to event" attributes. These helpers upgrade it,
 * both in the database and in older archives.
 */
export const LEGACY_LINK_TYPE = 'event_link';

export type LegacyAttribute = Omit<Attribute, 'type'> & { readonly type: string };

const UNIT_PRECISION: Record<Duration['unit'], Precision> = {
	years: 'year',
	months: 'month',
	days: 'day'
};
const PRECISION_RANK: Record<Precision, number> = { year: 0, month: 1, day: 2 };

const finer = (a: Precision, b: Precision): Precision =>
	PRECISION_RANK[a] >= PRECISION_RANK[b] ? a : b;

/**
 * The inclusive end matching start + duration: the last period before the duration runs out,
 * at whichever precision is finer, so "1914 + 4 years" ends in 1917 and keeps its length.
 */
export const legacyEnd = (date: TimelineDate, duration: Duration | null): TimelineDate => {
	if (!duration || duration.amount === 0) return date;
	const precision = finer(date.precision, UNIT_PRECISION[duration.unit]);
	return fromDayNumber(addDuration(date, duration) - 1, precision);
};

export const isLegacyLink = (a: Pick<LegacyAttribute, 'type'>): boolean =>
	a.type === LEGACY_LINK_TYPE;

/** One event of a timeline with only its legacy links. */
export type LinkSource = {
	readonly id: string;
	readonly title: string;
	readonly links: readonly LegacyAttribute[];
};

export type DroppedLink = { readonly from: string; readonly to: string; readonly reason: string };

export type ChosenParents = {
	/** Event id → the link attribute that becomes its Parent Event. */
	readonly parents: ReadonlyMap<string, LegacyAttribute>;
	readonly dropped: readonly DroppedLink[];
};

const asParent = (link: LegacyAttribute): Attribute => ({ ...link, type: 'parent_event' });

const RULES_REASON =
	'it would break the sub-event rules (a loop, a missing event, or more than 3 levels)';
const EXTRA_REASON = 'an event can have only one Parent Event';

/**
 * Picks each event's first link as its Parent Event when that keeps the hierarchy valid.
 * Every other link is reported as dropped.
 */
export const chooseParents = (events: readonly LinkSource[]): ChosenParents => {
	const titles = new Map(events.map((e) => [e.id, e.title]));
	const parents = new Map<string, LegacyAttribute>();
	const dropped: DroppedLink[] = [];
	const drop = (from: LinkSource, link: LegacyAttribute, reason: string) =>
		dropped.push({ from: from.title, to: titles.get(link.value) ?? 'a missing event', reason });
	const withParents = (extra: Map<string, LegacyAttribute>) =>
		events.map((e) => ({ ...e, attributes: extra.has(e.id) ? [asParent(extra.get(e.id)!)] : [] }));
	for (const event of events) {
		const [first, ...rest] = event.links;
		rest.forEach((link) => drop(event, link, EXTRA_REASON));
		if (!first) continue;
		const tried = new Map(parents).set(event.id, first);
		if (validateHierarchy(withParents(tried)).ok) parents.set(event.id, first);
		else drop(event, first, RULES_REASON);
	}
	return { parents, dropped };
};

/** An event's attributes with its chosen link turned into a Parent Event and other links removed. */
export const upgradeAttributes = (
	attributes: readonly LegacyAttribute[],
	parent: LegacyAttribute | undefined
): Attribute[] =>
	attributes.flatMap((a) => {
		if (!isLegacyLink(a)) return [a as Attribute];
		return a.id === parent?.id ? [asParent(a)] : [];
	});

export const describeDroppedLink = (d: DroppedLink): string =>
	`Removed the link from "${d.from}" to "${d.to}": ${d.reason}.`;
