import {
	addDuration,
	toDayNumber,
	toEndDayNumber,
	type Duration,
	type TimelineDate
} from './dates';

export type Shape = 'circle' | 'square' | 'diamond' | 'bar';
export const SHAPES: readonly Shape[] = ['circle', 'square', 'diamond', 'bar'];

export type EventStyle = {
	readonly font: string;
	readonly textColor: string;
	readonly fillColor: string;
	readonly shape: Shape;
};

export type AttributeType = 'text' | 'image' | 'document' | 'url' | 'event_link';
export const ATTRIBUTE_TYPES: readonly AttributeType[] = [
	'text',
	'image',
	'document',
	'url',
	'event_link'
];

/**
 * A custom field. `value` holds text, a URL, an upload reference (`upload:<name>`),
 * or, for `event_link`, the id of another event in the same timeline.
 */
export type Attribute = {
	readonly id: string;
	readonly type: AttributeType;
	readonly label: string;
	readonly value: string;
};

export type TimelineEvent = {
	readonly id: string;
	readonly timelineId: string;
	readonly title: string;
	readonly date: TimelineDate;
	readonly duration: Duration | null;
	readonly summary: string;
	readonly description: string;
	readonly tags: readonly string[];
	readonly style: EventStyle;
	readonly attributes: readonly Attribute[];
};

export type Timeline = {
	readonly id: string;
	readonly name: string;
	readonly start: TimelineDate;
	readonly end: TimelineDate;
	readonly createdAt: number;
	readonly updatedAt: number;
};

export type DayRange = { readonly startDay: number; readonly endDay: number };

export const DEFAULT_STYLE: EventStyle = {
	font: 'sans-serif',
	textColor: '#1f2937',
	fillColor: '#3b82f6',
	shape: 'circle'
};

export const UPLOAD_PREFIX = 'upload:';

export const isUploadRef = (value: string): boolean => value.startsWith(UPLOAD_PREFIX);
export const uploadName = (value: string): string => value.slice(UPLOAD_PREFIX.length);
export const toUploadRef = (name: string): string => `${UPLOAD_PREFIX}${name}`;

export const hasDuration = (event: Pick<TimelineEvent, 'duration'>): boolean =>
	event.duration !== null && event.duration.amount > 0;

/** The days an event covers: a point event starts and ends on the same day. */
export const eventSpan = (event: Pick<TimelineEvent, 'date' | 'duration'>): DayRange => {
	const startDay = toDayNumber(event.date);
	const endDay =
		event.duration && event.duration.amount > 0
			? addDuration(event.date, event.duration)
			: startDay;
	return { startDay, endDay };
};

export const timelineSpan = (timeline: Pick<Timeline, 'start' | 'end'>): DayRange => ({
	startDay: toDayNumber(timeline.start),
	endDay: toEndDayNumber(timeline.end)
});

export const isWithin = (inner: DayRange, outer: DayRange): boolean =>
	inner.startDay >= outer.startDay && inner.endDay <= outer.endDay;

/** Upload references used by an event's attributes. */
export const eventUploads = (event: Pick<TimelineEvent, 'attributes'>): string[] =>
	event.attributes.filter((a) => isUploadRef(a.value)).map((a) => uploadName(a.value));
