import { isSameDate, toDayNumber, toEndDayNumber, type TimelineDate } from './dates';

export type Shape = 'circle' | 'square' | 'diamond' | 'bar';
export const SHAPES: readonly Shape[] = ['circle', 'square', 'diamond', 'bar'];

export type EventStyle = {
	readonly font: string;
	readonly textColor: string;
	readonly fillColor: string;
	readonly shape: Shape;
};

export type AttributeType = 'text' | 'image' | 'document' | 'url' | 'parent_event';
export const ATTRIBUTE_TYPES: readonly AttributeType[] = [
	'text',
	'image',
	'document',
	'url',
	'parent_event'
];

/**
 * A custom field. `value` holds text, a URL, an upload reference (`upload:<name>`),
 * or, for `parent_event`, the id of the event's parent in the same timeline.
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
	/** First period the event covers. */
	readonly start: TimelineDate;
	/** Last period the event covers, inclusive. Equal to `start` for a single moment. */
	readonly end: TimelineDate;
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
	fillColor: '#b0492a',
	shape: 'circle'
};

export const UPLOAD_PREFIX = 'upload:';

export const isUploadRef = (value: string): boolean => value.startsWith(UPLOAD_PREFIX);
export const uploadName = (value: string): string => value.slice(UPLOAD_PREFIX.length);
export const toUploadRef = (name: string): string => `${UPLOAD_PREFIX}${name}`;

type Dated = Pick<TimelineEvent, 'start' | 'end'>;

/** A single moment: the start and end name the same period. It is drawn as a marker. */
export const isMoment = (event: Dated): boolean => isSameDate(event.start, event.end);

/**
 * The days an event's bar covers, from the first day of its start up to (not including) the day
 * after its end, so a bar's width is its length in days. A single moment has no length.
 */
export const eventSpan = (event: Dated): DayRange => {
	const startDay = toDayNumber(event.start);
	return { startDay, endDay: isMoment(event) ? startDay : toEndDayNumber(event.end) + 1 };
};

/** The days a timeline covers, from the first day of its start to the last day of its end. */
export const timelineSpan = (timeline: Pick<Timeline, 'start' | 'end'>): DayRange => ({
	startDay: toDayNumber(timeline.start),
	endDay: toEndDayNumber(timeline.end)
});

type Span = Pick<Timeline, 'start' | 'end'>;

/** True when `inner` starts no earlier and ends no later than `outer`, both inclusive. */
export const isDatedWithin = (inner: Span, outer: Span): boolean =>
	toDayNumber(inner.start) >= toDayNumber(outer.start) &&
	toEndDayNumber(inner.end) <= toEndDayNumber(outer.end);

/** Upload references used by an event's attributes. */
export const eventUploads = (event: Pick<TimelineEvent, 'attributes'>): string[] =>
	event.attributes.filter((a) => isUploadRef(a.value)).map((a) => uploadName(a.value));
