import type { Client, InStatement } from '@libsql/client';
import { z } from 'zod';
import type { Duration, TimelineDate } from '../../domain/dates';
import {
	LEGACY_LINK_TYPE,
	chooseParents,
	describeDroppedLink,
	legacyEnd,
	type LegacyAttribute,
	type LinkSource
} from '../../domain/legacy';
import { eventSpan } from '../../domain/model';
import { dateSchema, durationSchema } from '../../domain/schemas';

type LegacyEventRow = {
	readonly id: string;
	readonly timelineId: string;
	readonly title: string;
	readonly start: TimelineDate;
	readonly duration: Duration | null;
};

const LEGACY_COLUMN = 'duration_amount';

const parseOrThrow = <T>(schema: z.ZodType<T>, value: unknown, where: string): T => {
	const parsed = schema.safeParse(value);
	if (!parsed.success)
		throw new Error(`Cannot upgrade ${where} in the database: ${parsed.error.message}`);
	return parsed.data;
};

const nullable = (value: unknown) => (value === null ? undefined : value);

const toLegacyEvent = (row: Record<string, unknown>): LegacyEventRow => {
	const where = `event ${String(row.id)}`;
	const start = { year: row.year, month: nullable(row.month), day: nullable(row.day) };
	return {
		id: String(row.id),
		timelineId: String(row.timeline_id),
		title: String(row.title),
		start: parseOrThrow(dateSchema, { ...start, precision: row.precision }, `date of ${where}`),
		duration:
			row.duration_amount === null
				? null
				: parseOrThrow(
						durationSchema,
						{ amount: row.duration_amount, unit: row.duration_unit },
						`duration of ${where}`
					)
	};
};

const hasLegacyColumns = async (client: Client): Promise<boolean> =>
	(await client.execute('PRAGMA table_info(events)')).rows.some((r) => r.name === LEGACY_COLUMN);

const readLinks = async (client: Client): Promise<Map<string, LegacyAttribute[]>> => {
	const rows = await client.execute({
		sql: 'SELECT id, event_id, label, value FROM event_attributes WHERE type = ? ORDER BY position',
		args: [LEGACY_LINK_TYPE]
	});
	const links = new Map<string, LegacyAttribute[]>();
	for (const r of rows.rows) {
		const link = {
			id: String(r.id),
			type: LEGACY_LINK_TYPE,
			label: String(r.label),
			value: String(r.value)
		};
		links.set(String(r.event_id), [...(links.get(String(r.event_id)) ?? []), link]);
	}
	return links;
};

const endStatement = (event: LegacyEventRow): InStatement => {
	const end = legacyEnd(event.start, event.duration);
	return {
		sql: 'UPDATE events SET "end" = ?, end_day = ? WHERE id = ?',
		args: [JSON.stringify(end), eventSpan({ start: event.start, end }).endDay, event.id]
	};
};

/** Chooses Parent Events per timeline; links never cross timelines, so each is independent. */
const parentChoices = (
	events: readonly LegacyEventRow[],
	links: Map<string, LegacyAttribute[]>
) => {
	const byTimeline = Map.groupBy(events, (e) => e.timelineId);
	return [...byTimeline.values()].map((timelineEvents) =>
		chooseParents(timelineEvents.map((e): LinkSource => ({ ...e, links: links.get(e.id) ?? [] })))
	);
};

/**
 * Converts events saved with a duration and "link to event" attributes to start/end dates and
 * Parent Events, all in one transaction, then drops the old columns. Returns a note for each
 * link that could not become a Parent Event. Does nothing once the data is upgraded.
 */
export const upgradeLegacyData = async (client: Client): Promise<string[]> => {
	if (!(await hasLegacyColumns(client))) return [];
	const events = (
		await client.execute(
			'SELECT id, timeline_id, title, year, month, day, precision, duration_amount, duration_unit FROM events'
		)
	).rows.map((row) => toLegacyEvent(row as Record<string, unknown>));
	const choices = parentChoices(events, await readLinks(client));
	const kept = choices.flatMap((c) => [...c.parents.values()]);
	await client.batch(
		[
			...events.map(endStatement),
			...kept.map((link) => ({
				sql: "UPDATE event_attributes SET type = 'parent_event' WHERE id = ?",
				args: [link.id]
			})),
			{ sql: 'DELETE FROM event_attributes WHERE type = ?', args: [LEGACY_LINK_TYPE] },
			'ALTER TABLE events DROP COLUMN duration_amount',
			'ALTER TABLE events DROP COLUMN duration_unit'
		],
		'write'
	);
	return choices.flatMap((c) => c.dropped.map(describeDroppedLink));
};
