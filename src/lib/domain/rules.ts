import { formatDate } from './dateFormat';
import { compareDates } from './dates';
import {
	eventSpan,
	isWithin,
	timelineSpan,
	type Attribute,
	type Timeline,
	type TimelineEvent
} from './model';
import { err, ok, type Result } from './result';

type Range = Pick<Timeline, 'start' | 'end'>;
type Dated = Pick<TimelineEvent, 'date' | 'duration'>;

export const validateTimelineRange = (range: Range): Result<Range> =>
	compareDates(range.start, range.end) < 0 &&
	timelineSpan(range).startDay < timelineSpan(range).endDay
		? ok(range)
		: err('The start date must come before the end date.');

export const isEventInRange = (event: Dated, range: Range): boolean =>
	isWithin(eventSpan(event), timelineSpan(range));

export const validateEventInRange = (event: Dated, range: Range): Result<true> => {
	if (isEventInRange(event, range)) return ok(true);
	return err(
		`The event must start and end within the timeline (${formatDate(range.start)} – ${formatDate(range.end)}). Move it or shorten its duration.`
	);
};

/** Events that would fall outside a new range, e.g. when a timeline is shrunk. */
export const eventsOutsideRange = <E extends Dated>(events: readonly E[], range: Range): E[] =>
	events.filter((event) => !isEventInRange(event, range));

/** Every `event_link` must point to another existing event in the same timeline. */
export const validateEventLinks = (
	eventId: string,
	attributes: readonly Attribute[],
	timelineEventIds: ReadonlySet<string>
): Result<true> => {
	const bad = attributes.find(
		(a) => a.type === 'event_link' && (a.value === eventId || !timelineEventIds.has(a.value))
	);
	if (!bad) return ok(true);
	return err(
		`The link "${bad.label || 'untitled'}" must point to another event in this timeline. Choose an event from the list.`
	);
};

const linksTo = (attribute: Attribute, ids: ReadonlySet<string>): boolean =>
	attribute.type === 'event_link' && ids.has(attribute.value);

/** Removes links to deleted events. Returns only the events that changed. */
export const removeLinksTo = (
	events: readonly TimelineEvent[],
	deletedIds: ReadonlySet<string>
): TimelineEvent[] =>
	events
		.filter((e) => !deletedIds.has(e.id) && e.attributes.some((a) => linksTo(a, deletedIds)))
		.map((e) => ({ ...e, attributes: e.attributes.filter((a) => !linksTo(a, deletedIds)) }));

/** How many links point at any of the given events from other events. */
export const countLinksTo = (
	events: readonly TimelineEvent[],
	targetIds: ReadonlySet<string>
): number =>
	events
		.filter((e) => !targetIds.has(e.id))
		.flatMap((e) => e.attributes)
		.filter((a) => linksTo(a, targetIds)).length;
