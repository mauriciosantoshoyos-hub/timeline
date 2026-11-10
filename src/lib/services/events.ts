import { childrenOf, validateHierarchy } from '../domain/hierarchy';
import type { Timeline, TimelineEvent } from '../domain/model';
import { ok } from '../domain/result';
import { validateEventInRange } from '../domain/rules';
import { eventInputSchema, type EventInput } from '../domain/schemas';
import type { Clock, FileStore, IdGenerator, TimelineStore } from './deps';
import { asInvalid, invalid, notFound, parseWith, type AppResult } from './errors';
import { removeUnusedUploads } from './uploads';

type Deps = { store: TimelineStore; files: FileStore; clock: Clock; newId: IdGenerator };

/** Checks the range and sub-event rules for an event about to be saved in `timeline`. */
const checkEvent = async (
	store: TimelineStore,
	timeline: Timeline,
	event: TimelineEvent
): Promise<AppResult<TimelineEvent>> => {
	const range = asInvalid(validateEventInRange(event, timeline));
	if (!range.ok) return range;
	const others = (await store.listEvents(timeline.id)).filter((e) => e.id !== event.id);
	const hierarchy = asInvalid(validateHierarchy([...others, event]));
	return hierarchy.ok ? ok(event) : hierarchy;
};

const subEventsBlockMessage = (count: number): string =>
	`This event has ${count} sub-event${count === 1 ? '' : 's'}. Delete them or give them a different Parent Event first.`;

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

	/** Copies every field, including the Parent Event, so the copy is a sibling of the original. */
	const duplicate = async (id: string): Promise<AppResult<TimelineEvent>> => {
		const existing = await store.getEvent(id);
		if (!existing) return notFound('Event');
		const timeline = (await store.getTimeline(existing.timelineId)) as Timeline;
		const attributes = existing.attributes.map((a) => ({ ...a, id: newId() }));
		return save(timeline, { ...existing, id: newId(), attributes });
	};

	const remove = async (id: string): Promise<AppResult<true>> => {
		const existing = await store.getEvent(id);
		if (!existing) return notFound('Event');
		const timeline = (await store.getTimeline(existing.timelineId)) as Timeline;
		const subEvents = childrenOf(await store.listEvents(timeline.id), id).length;
		if (subEvents) return invalid(subEventsBlockMessage(subEvents));
		await store.commit({ deleteEventIds: [id], timelines: [touch(timeline)] });
		await removeUnusedUploads({ store, files });
		return ok(true);
	};

	const list = async (timelineId: string): Promise<AppResult<TimelineEvent[]>> =>
		(await store.getTimeline(timelineId))
			? ok(await store.listEvents(timelineId))
			: notFound('Timeline');

	return { create, update, duplicate, remove, list };
};

export type EventService = ReturnType<typeof makeEventService>;
