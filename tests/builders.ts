import {
	DEFAULT_STYLE,
	type Attribute,
	type Timeline,
	type TimelineEvent
} from '../src/lib/domain/model';
import type { TimelineDate } from '../src/lib/domain/dates';

export const year = (y: number): TimelineDate => ({ year: y, precision: 'year' });
export const month = (y: number, m: number): TimelineDate => ({
	year: y,
	month: m,
	precision: 'month'
});
export const day = (y: number, m: number, d: number): TimelineDate => ({
	year: y,
	month: m,
	day: d,
	precision: 'day'
});

export const makeTimeline = (overrides: Partial<Timeline> = {}): Timeline => ({
	id: 'tl-1',
	name: 'History',
	start: year(-1000),
	end: year(2000),
	createdAt: 1,
	updatedAt: 1,
	...overrides
});

/** A single-moment event in 100 AD unless overridden. */
export const makeEvent = (overrides: Partial<TimelineEvent> = {}): TimelineEvent => ({
	id: 'ev-1',
	timelineId: 'tl-1',
	title: 'Event',
	start: year(100),
	end: overrides.start ?? year(100),
	summary: '',
	description: '',
	tags: [],
	style: DEFAULT_STYLE,
	attributes: [],
	...overrides
});

/** A Parent Event attribute pointing at `parentId`. */
export const parentAttr = (parentId: string, id = `parent-of-${parentId}`): Attribute => ({
	id,
	type: 'parent_event',
	label: '',
	value: parentId
});

/** Event input as the API receives it (no id or timelineId). */
export const eventInput = (overrides: Record<string, unknown> = {}) => ({
	title: 'Event',
	start: year(100),
	end: overrides.start ?? year(100),
	summary: '',
	description: '',
	tags: [],
	style: DEFAULT_STYLE,
	attributes: [],
	...overrides
});
