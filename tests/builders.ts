import { DEFAULT_STYLE, type Timeline, type TimelineEvent } from '../src/lib/domain/model';
import type { TimelineDate } from '../src/lib/domain/dates';

export const year = (y: number): TimelineDate => ({ year: y, precision: 'year' });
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

export const makeEvent = (overrides: Partial<TimelineEvent> = {}): TimelineEvent => ({
	id: 'ev-1',
	timelineId: 'tl-1',
	title: 'Event',
	date: year(100),
	duration: null,
	summary: '',
	description: '',
	tags: [],
	style: DEFAULT_STYLE,
	attributes: [],
	...overrides
});

/** Event input as the API receives it (no id or timelineId). */
export const eventInput = (overrides: Record<string, unknown> = {}) => ({
	title: 'Event',
	date: year(100),
	duration: null,
	summary: '',
	description: '',
	tags: [],
	style: DEFAULT_STYLE,
	attributes: [],
	...overrides
});
