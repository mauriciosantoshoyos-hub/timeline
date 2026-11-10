import type { Timeline } from '../domain/model';
import { ok } from '../domain/result';
import { countChildrenOf } from '../domain/hierarchy';
import { eventsOutsideRange, validateTimelineRange } from '../domain/rules';
import { timelineInputSchema, type TimelineInput } from '../domain/schemas';
import type { Clock, FileStore, IdGenerator, TimelineStore } from './deps';
import { asInvalid, notFound, parseWith, type AppResult } from './errors';
import { removeUnusedUploads } from './uploads';
import { deleteEventsChanges } from './eventChanges';

type Deps = { store: TimelineStore; files: FileStore; clock: Clock; newId: IdGenerator };

export type EventSummary = { readonly id: string; readonly title: string };

export type UpdateOutcome =
	| { readonly status: 'saved'; readonly timeline: Timeline }
	| {
			readonly status: 'confirm';
			readonly eventsToDelete: readonly EventSummary[];
			/** Sub-events that stay but lose their Parent Event because it is deleted. */
			readonly subEventsDetached: number;
	  };

const parseInput = (input: unknown): AppResult<TimelineInput> => {
	const parsed = parseWith(timelineInputSchema, input);
	if (!parsed.ok) return parsed;
	const range = asInvalid(validateTimelineRange(parsed.value));
	return range.ok ? parsed : range;
};

export const makeTimelineService = ({ store, files, clock, newId }: Deps) => {
	const create = async (input: unknown): Promise<AppResult<Timeline>> => {
		const parsed = parseInput(input);
		if (!parsed.ok) return parsed;
		const now = clock.now();
		const timeline: Timeline = { id: newId(), ...parsed.value, createdAt: now, updatedAt: now };
		await store.commit({ timelines: [timeline] });
		return ok(timeline);
	};

	/**
	 * Saves a new name or range. Shrinking past existing events needs `confirm` and deletes them;
	 * their sub-events inside the new range stay as top-level events.
	 */
	const update = async (
		id: string,
		input: unknown,
		confirm: boolean
	): Promise<AppResult<UpdateOutcome>> => {
		const existing = await store.getTimeline(id);
		if (!existing) return notFound('Timeline');
		const parsed = parseInput(input);
		if (!parsed.ok) return parsed;
		const events = await store.listEvents(id);
		const outside = eventsOutsideRange(events, parsed.value);
		const outsideIds = new Set(outside.map((e) => e.id));
		if (outside.length && !confirm) {
			const eventsToDelete = outside.map((e) => ({ id: e.id, title: e.title }));
			return ok({
				status: 'confirm',
				eventsToDelete,
				subEventsDetached: countChildrenOf(events, outsideIds)
			});
		}
		const timeline: Timeline = { ...existing, ...parsed.value, updatedAt: clock.now() };
		await store.commit({ ...deleteEventsChanges(events, outsideIds), timelines: [timeline] });
		if (outside.length) await removeUnusedUploads({ store, files });
		return ok({ status: 'saved', timeline });
	};

	const remove = async (id: string): Promise<AppResult<true>> => {
		if (!(await store.getTimeline(id))) return notFound('Timeline');
		await store.commit({ deleteTimelineIds: [id] });
		await removeUnusedUploads({ store, files });
		return ok(true);
	};

	const get = async (id: string): Promise<AppResult<Timeline>> => {
		const timeline = await store.getTimeline(id);
		return timeline ? ok(timeline) : notFound('Timeline');
	};

	return { create, update, remove, get, list: () => store.listTimelines() };
};

export type TimelineService = ReturnType<typeof makeTimelineService>;
