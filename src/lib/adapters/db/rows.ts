import { z } from 'zod';
import type { DayRange, Timeline, TimelineEvent } from '../../domain/model';
import { attributeSchema, dateSchema, durationSchema, styleSchema } from '../../domain/schemas';
import type { eventAttributes, events, eventTags, timelines } from './schema';

type TimelineRow = typeof timelines.$inferSelect;
type EventRow = typeof events.$inferSelect;
type AttributeRow = typeof eventAttributes.$inferSelect;
type TagRow = typeof eventTags.$inferSelect;

/** DB reads are validated so a corrupted row fails loudly instead of spreading bad data. */
const parseJsonColumn = <T>(schema: z.ZodType<T>, text: string, where: string): T => {
	const parsed = schema.safeParse(JSON.parse(text));
	if (!parsed.success)
		throw new Error(`Corrupted ${where} in the database: ${parsed.error.message}`);
	return parsed.data;
};

const parseColumn = <T>(schema: z.ZodType<T>, value: unknown, where: string): T => {
	const parsed = schema.safeParse(value);
	if (!parsed.success)
		throw new Error(`Corrupted ${where} in the database: ${parsed.error.message}`);
	return parsed.data;
};

export const toTimeline = (row: TimelineRow): Timeline => ({
	id: row.id,
	name: row.name,
	start: parseJsonColumn(dateSchema, row.start, `start date of timeline ${row.id}`),
	end: parseJsonColumn(dateSchema, row.end, `end date of timeline ${row.id}`),
	createdAt: row.createdAt,
	updatedAt: row.updatedAt
});

export const toTimelineRow = (t: Timeline): TimelineRow => ({
	id: t.id,
	name: t.name,
	start: JSON.stringify(t.start),
	end: JSON.stringify(t.end),
	createdAt: t.createdAt,
	updatedAt: t.updatedAt
});

const nullToUndefined = <T>(value: T | null): T | undefined => value ?? undefined;

export const toEvent = (row: EventRow, attrs: AttributeRow[], tags: TagRow[]): TimelineEvent => {
	const where = `event ${row.id}`;
	return {
		id: row.id,
		timelineId: row.timelineId,
		title: row.title,
		date: parseColumn(
			dateSchema,
			{
				year: row.year,
				month: nullToUndefined(row.month),
				day: nullToUndefined(row.day),
				precision: row.precision
			},
			`date of ${where}`
		),
		duration:
			row.durationAmount === null
				? null
				: parseColumn(
						durationSchema,
						{ amount: row.durationAmount, unit: row.durationUnit },
						`duration of ${where}`
					),
		summary: row.summary,
		description: row.description,
		tags: tags.map((t) => t.tag).sort(),
		style: parseJsonColumn(styleSchema, row.style, `style of ${where}`),
		attributes: attrs.map((a) =>
			parseColumn(
				attributeSchema,
				{ id: a.id, type: a.type, label: a.label, value: a.value },
				`attribute of ${where}`
			)
		)
	};
};

export const toEventRow = (e: TimelineEvent, span: DayRange, now: number): EventRow => ({
	id: e.id,
	timelineId: e.timelineId,
	title: e.title,
	year: e.date.year,
	month: e.date.month ?? null,
	day: e.date.day ?? null,
	precision: e.date.precision,
	startDay: span.startDay,
	endDay: span.endDay,
	durationAmount: e.duration?.amount ?? null,
	durationUnit: e.duration?.unit ?? null,
	summary: e.summary,
	description: e.description,
	style: JSON.stringify(e.style),
	createdAt: now,
	updatedAt: now
});
