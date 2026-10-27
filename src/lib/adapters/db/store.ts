import { asc, eq, inArray, like } from 'drizzle-orm';
import type { LibSQLDatabase } from 'drizzle-orm/libsql';
import { eventSpan, uploadName, UPLOAD_PREFIX, type TimelineEvent } from '../../domain/model';
import type { StoreChanges, TimelineStore } from '../../services/deps';
import { toEvent, toEventRow, toTimeline, toTimelineRow } from './rows';
import { eventAttributes, events, eventTags, timelines } from './schema';

type Db = LibSQLDatabase<Record<string, never>>;
type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
type AttributeRow = typeof eventAttributes.$inferSelect;
type TagRow = typeof eventTags.$inferSelect;

const groupBy = <T>(rows: readonly T[], key: (row: T) => string): Map<string, T[]> =>
	rows.reduce((map, row) => map.set(key(row), [...(map.get(key(row)) ?? []), row]), new Map());

const deleteEventChildren = async (tx: Tx, ids: string[]): Promise<void> => {
	await tx.delete(eventAttributes).where(inArray(eventAttributes.eventId, ids));
	await tx.delete(eventTags).where(inArray(eventTags.eventId, ids));
};

const deleteEvents = async (tx: Tx, ids: string[]): Promise<void> => {
	if (!ids.length) return;
	await deleteEventChildren(tx, ids);
	await tx.delete(events).where(inArray(events.id, ids));
};

const deleteTimelines = async (tx: Tx, ids: string[]): Promise<void> => {
	if (!ids.length) return;
	const owned = await tx
		.select({ id: events.id })
		.from(events)
		.where(inArray(events.timelineId, ids));
	await deleteEvents(
		tx,
		owned.map((e) => e.id)
	);
	await tx.delete(timelines).where(inArray(timelines.id, ids));
};

const upsertEvent = async (tx: Tx, event: TimelineEvent, now: number): Promise<void> => {
	const row = toEventRow(event, eventSpan(event), now);
	const { id: _id, createdAt: _created, ...update } = row;
	await tx.insert(events).values(row).onConflictDoUpdate({ target: events.id, set: update });
	await deleteEventChildren(tx, [event.id]);
	const attrs = event.attributes.map((a, position) => ({ ...a, eventId: event.id, position }));
	if (attrs.length) await tx.insert(eventAttributes).values(attrs);
	const tags = event.tags.map((tag) => ({ eventId: event.id, tag }));
	if (tags.length) await tx.insert(eventTags).values(tags);
};

export const makeDbStore = (db: Db, now: () => number): TimelineStore => {
	const hydrate = async (rows: (typeof events.$inferSelect)[]): Promise<TimelineEvent[]> => {
		const ids = rows.map((r) => r.id);
		if (!ids.length) return [];
		const attrs: AttributeRow[] = await db
			.select()
			.from(eventAttributes)
			.where(inArray(eventAttributes.eventId, ids))
			.orderBy(asc(eventAttributes.position));
		const tags: TagRow[] = await db.select().from(eventTags).where(inArray(eventTags.eventId, ids));
		const attrsBy = groupBy(attrs, (a) => a.eventId);
		const tagsBy = groupBy(tags, (t) => t.eventId);
		return rows.map((r) => toEvent(r, attrsBy.get(r.id) ?? [], tagsBy.get(r.id) ?? []));
	};

	return {
		listTimelines: async () =>
			(await db.select().from(timelines).orderBy(asc(timelines.name))).map(toTimeline),
		getTimeline: async (id) => {
			const [row] = await db.select().from(timelines).where(eq(timelines.id, id));
			return row ? toTimeline(row) : null;
		},
		listEvents: async (timelineId) =>
			hydrate(
				await db
					.select()
					.from(events)
					.where(eq(events.timelineId, timelineId))
					.orderBy(asc(events.startDay), asc(events.title))
			),
		getEvent: async (id) =>
			(await hydrate(await db.select().from(events).where(eq(events.id, id))))[0] ?? null,
		usedUploads: async () => {
			const rows = await db
				.select({ value: eventAttributes.value })
				.from(eventAttributes)
				.where(like(eventAttributes.value, `${UPLOAD_PREFIX}%`));
			return new Set(rows.map((r) => uploadName(r.value)));
		},
		commit: (changes: StoreChanges) =>
			db.transaction(async (tx) => {
				await deleteTimelines(tx, [...(changes.deleteTimelineIds ?? [])]);
				await deleteEvents(tx, [...(changes.deleteEventIds ?? [])]);
				for (const t of changes.timelines ?? []) {
					const row = toTimelineRow(t);
					await tx
						.insert(timelines)
						.values(row)
						.onConflictDoUpdate({ target: timelines.id, set: row });
				}
				for (const e of changes.events ?? []) await upsertEvent(tx, e, now());
			})
	};
};
