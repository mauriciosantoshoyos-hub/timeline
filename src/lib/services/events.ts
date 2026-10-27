import type { Timeline, TimelineEvent } from '../domain/model';
import { ok } from '../domain/result';
import { countLinksTo, validateEventInRange, validateEventLinks } from '../domain/rules';
import { eventInputSchema, type EventInput } from '../domain/schemas';
import type { Clock, FileStore, IdGenerator, TimelineStore } from './deps';
import { deleteEventsChanges } from './eventChanges';
import { asInvalid, notFound, parseWith, type AppResult } from './errors';
import { removeUnusedUploads } from './uploads';

type Deps = { store: TimelineStore; files: FileStore; clock: Clock; newId: IdGenerator };

/** Checks the range and link rules for an event about to be saved in `timeline`. */
const checkEvent = async (
	store: TimelineStore,
	timeline: Timeline,
	event: TimelineEvent
): Promise<AppResult<TimelineEvent>> => {
	const range = asInvalid(validateEventInRange(event, timeline));
	if (!range.ok) return range;
	const ids = new Set((await store.listEvents(timeline.id)).map((e) => e.id));
	const links = asInvalid(validateEventLinks(event.id, event.attributes, ids));
	return links.ok ? ok(event) : links;
};

export const makeEventService = ({ store, files, clock, newId }: Deps) => {
	const touch = (timeline: Timeline): Timeline => ({ ...timeline, updatedAt: clock.now() });

	const save = async (
		timeline: Timeline,
		event: TimelineEvent
	): Promise<AppResult<TimelineEvent>> => {
		const checked = await checkEvent(store, timeline, event);
		if (!checked.ok) return checked;
		await store.commit({ events: [event], timelines: [touch(timeline)] });
		return checked;
	};

	const parse = (input: unknown): AppResult<EventInput> => parseWith(eventInputSchema, input);

	const create = async (timelineId: string, input: unknown): Promise<AppResult<TimelineEvent>> => {
		const timeline = await store.getTimeline(timelineId);
		if (!timeline) return notFound('Timeline');
		const parsed = parse(input);
		if (!parsed.ok) return parsed;
		return save(timeline, { ...parsed.value, id: newId(), timelineId });
	};

	const update = async (id: string, input: unknown): Promise<AppResult<TimelineEvent>> => {
		const existing = await store.getEvent(id);
		if (!existing) return notFound('Event');
		const parsed = parse(input);
		if (!parsed.ok) return parsed;
		const timeline = (await store.getTimeline(existing.timelineId)) as Timeline;
		const saved = await save(timeline, { ...parsed.value, id, timelineId: existing.timelineId });
		if (saved.ok) await removeUnusedUploads({ store, files });
		return saved;
	};

	/** Copies every field; links that pointed to the original keep pointing to it. */
	const duplicate = async (id: string): Promise<AppResult<TimelineEvent>> => {
		const existing = await store.getEvent(id);
		if (!existing) return notFound('Event');
		const timeline = (await store.getTimeline(existing.timelineId)) as Timeline;
		const attributes = existing.attributes.map((a) => ({ ...a, id: newId() }));
		return save(timeline, { ...existing, id: newId(), attributes });
	};

	/** How many links would be removed by deleting the event. */
	const deletePreview = async (id: string): Promise<AppResult<{ linksRemoved: number }>> => {
		const existing = await store.getEvent(id);
		if (!existing) return notFound('Event');
		const events = await store.listEvents(existing.timelineId);
		return ok({ linksRemoved: countLinksTo(events, new Set([id])) });
	};

	const remove = async (id: string): Promise<AppResult<true>> => {
		const existing = await store.getEvent(id);
		if (!existing) return notFound('Event');
		const timeline = (await store.getTimeline(existing.timelineId)) as Timeline;
		const events = await store.listEvents(timeline.id);
		await store.commit({
			...deleteEventsChanges(events, new Set([id])),
			timelines: [touch(timeline)]
		});
		await removeUnusedUploads({ store, files });
		return ok(true);
	};

	const list = async (timelineId: string): Promise<AppResult<TimelineEvent[]>> =>
		(await store.getTimeline(timelineId))
			? ok(await store.listEvents(timelineId))
			: notFound('Timeline');

	return { create, update, duplicate, deletePreview, remove, list };
};

export type EventService = ReturnType<typeof makeEventService>;
