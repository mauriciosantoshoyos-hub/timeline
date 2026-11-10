import { formatDate, formatElapsed } from './dateFormat';
import { elapsedBetween } from './dates';
import { eventSpan, isMoment, type TimelineEvent } from './model';

type Dated = Pick<TimelineEvent, 'start' | 'end'>;

/** How long an event lasts, counting its start and end periods in full; null for a moment. */
export const eventDuration = (event: Dated): string | null => {
	if (isMoment(event)) return null;
	const span = eventSpan(event);
	return formatElapsed(elapsedBetween(span.startDay, span.endDay));
};

/** "1914 AD – 1918 AD · 5 years", or just the date for a single moment. */
export const describeWhen = (event: Dated): string => {
	const duration = eventDuration(event);
	if (duration === null) return formatDate(event.start);
	return `${formatDate(event.start)} – ${formatDate(event.end)} · ${duration}`;
};
