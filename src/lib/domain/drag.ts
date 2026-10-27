import { shiftDateByDays, type TimelineDate } from './dates';
import type { Timeline, TimelineEvent } from './model';
import { isEventInRange } from './rules';

/**
 * The date an event lands on after being dragged by `deltaDays`. It keeps its precision and
 * moves in whole units of it. Returns null when the move would leave the timeline range.
 */
export const draggedDate = (
	event: Pick<TimelineEvent, 'date' | 'duration'>,
	deltaDays: number,
	range: Pick<Timeline, 'start' | 'end'>
): TimelineDate | null => {
	const date = shiftDateByDays(event.date, deltaDays);
	return isEventInRange({ ...event, date }, range) ? date : null;
};
