import { compareDates } from './dates';
import type { TimelineEvent } from './model';

type Searchable = Pick<TimelineEvent, 'title' | 'summary' | 'description' | 'attributes'>;

const searchableText = (event: Searchable): string[] => [
	event.title,
	event.summary,
	event.description,
	...event.attributes.filter((a) => a.type === 'text').flatMap((a) => [a.label, a.value])
];

/** Case-insensitive match on title, summary, description, and text attributes. */
export const matchesSearch = (event: Searchable, query: string): boolean => {
	const needle = query.trim().toLowerCase();
	if (!needle) return true;
	return searchableText(event).some((text) => text.toLowerCase().includes(needle));
};

/** An event matches when it has ANY of the selected tags; no selection matches everything. */
export const matchesTags = (
	event: Pick<TimelineEvent, 'tags'>,
	selected: readonly string[]
): boolean => selected.length === 0 || event.tags.some((tag) => selected.includes(tag));

export type EventFilter = { readonly query: string; readonly tags: readonly string[] };

export const applyFilter = <E extends TimelineEvent>(
	events: readonly E[],
	filter: EventFilter
): E[] => events.filter((e) => matchesSearch(e, filter.query) && matchesTags(e, filter.tags));

/** Sorted, unique tags used by a timeline's events. */
export const collectTags = (events: readonly Pick<TimelineEvent, 'tags'>[]): string[] =>
	[...new Set(events.flatMap((e) => e.tags))].sort((a, b) => a.localeCompare(b));

export type SortKey = 'date' | 'title';
export type SortDirection = 'asc' | 'desc';
export type SortOrder = { readonly key: SortKey; readonly direction: SortDirection };

const byTitle = (a: TimelineEvent, b: TimelineEvent): number =>
	a.title.localeCompare(b.title, undefined, { sensitivity: 'base' });

const byDate = (a: TimelineEvent, b: TimelineEvent): number =>
	compareDates(a.start, b.start) || byTitle(a, b);

export const sortEvents = <E extends TimelineEvent>(
	events: readonly E[],
	order: SortOrder
): E[] => {
	const compare = order.key === 'date' ? byDate : byTitle;
	const sign = order.direction === 'asc' ? 1 : -1;
	return [...events].sort((a, b) => sign * compare(a, b));
};
