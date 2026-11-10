import { formatDate } from './dateFormat';
import { compareDates, toDayNumber, toEndDayNumber } from './dates';
import { isDatedWithin, type Timeline, type TimelineEvent } from './model';
import { err, ok, type Result } from './result';

type Range = Pick<Timeline, 'start' | 'end'>;
type Dated = Pick<TimelineEvent, 'start' | 'end'>;

export const validateTimelineRange = (range: Range): Result<Range> =>
	compareDates(range.start, range.end) < 0
		? ok(range)
		: err('The start date must come before the end date.');

/** The end's period must not finish before the start's period begins. */
export const validateEventDates = <E extends Dated>(event: E): Result<E> =>
	toEndDayNumber(event.end) >= toDayNumber(event.start)
		? ok(event)
		: err('The end date must be on or after the start date.');

export const isEventInRange = (event: Dated, range: Range): boolean => isDatedWithin(event, range);

export const validateEventInRange = (event: Dated, range: Range): Result<true> => {
	if (isEventInRange(event, range)) return ok(true);
	return err(
		`The event must start and end within the timeline (${formatDate(range.start)} – ${formatDate(range.end)}). Change its start or end date.`
	);
};

/** Events that would fall outside a new range, e.g. when a timeline is shrunk. */
export const eventsOutsideRange = <E extends Dated>(events: readonly E[], range: Range): E[] =>
	events.filter((event) => !isEventInRange(event, range));
