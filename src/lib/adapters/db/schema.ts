import { index, integer, primaryKey, sqliteTable, text } from 'drizzle-orm/sqlite-core';

export const timelines = sqliteTable('timelines', {
	id: text('id').primaryKey(),
	name: text('name').notNull(),
	/** JSON-encoded TimelineDate. */
	start: text('start').notNull(),
	end: text('end').notNull(),
	createdAt: integer('created_at').notNull(),
	updatedAt: integer('updated_at').notNull()
});

export const events = sqliteTable(
	'events',
	{
		id: text('id').primaryKey(),
		timelineId: text('timeline_id')
			.notNull()
			.references(() => timelines.id, { onDelete: 'cascade' }),
		title: text('title').notNull(),
		year: integer('year').notNull(),
		month: integer('month'),
		day: integer('day'),
		precision: text('precision').notNull(),
		/** JSON-encoded TimelineDate: the last period the event covers, inclusive. */
		// Empty only between the 0001 migration and the legacy upgrade that fills it in.
		end: text('end').notNull().default(''),
		startDay: integer('start_day').notNull(),
		/** The day after the event's last day, so start_day..end_day is half-open. */
		endDay: integer('end_day').notNull(),
		summary: text('summary').notNull(),
		description: text('description').notNull(),
		/** JSON-encoded EventStyle. */
		style: text('style').notNull(),
		createdAt: integer('created_at').notNull(),
		updatedAt: integer('updated_at').notNull()
	},
	(t) => [index('events_timeline_start').on(t.timelineId, t.startDay)]
);

export const eventAttributes = sqliteTable(
	'event_attributes',
	{
		id: text('id').primaryKey(),
		eventId: text('event_id')
			.notNull()
			.references(() => events.id, { onDelete: 'cascade' }),
		position: integer('position').notNull(),
		type: text('type').notNull(),
		label: text('label').notNull(),
		value: text('value').notNull()
	},
	(t) => [index('event_attributes_event').on(t.eventId)]
);

export const eventTags = sqliteTable(
	'event_tags',
	{
		eventId: text('event_id')
			.notNull()
			.references(() => events.id, { onDelete: 'cascade' }),
		tag: text('tag').notNull()
	},
	(t) => [primaryKey({ columns: [t.eventId, t.tag] })]
);
