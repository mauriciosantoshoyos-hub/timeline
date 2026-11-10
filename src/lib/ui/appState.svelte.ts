import { fromDayNumber, type Precision, type TimelineDate } from '../domain/dates';
import {
	DEFAULT_STYLE,
	eventSpan,
	timelineSpan,
	type Timeline,
	type TimelineEvent
} from '../domain/model';
import { applyFilter, collectTags, matchesSearch, matchesTags } from '../domain/query';
import type { EventInput, TimelineInput } from '../domain/schemas';
import { clampViewport, fitRange, unionRange, type Viewport } from '../domain/viewport';
import type { Api } from './api';
import { makeEventSaver } from './eventSaves';

const DEFAULT_WIDTH = 1000;

export const NEW_EVENT_TITLE = 'New event';

export const toInput = (event: TimelineEvent): EventInput => ({
	title: event.title,
	start: event.start,
	end: event.end,
	summary: event.summary,
	description: event.description,
	tags: [...event.tags],
	style: event.style,
	attributes: [...event.attributes]
});

/** A single-moment event at `date`, optionally as a sub-event of `parentId`. */
export const newEventInput = (
	date: TimelineDate,
	parent: { readonly parentId: string; readonly attributeId: string } | null = null
): EventInput => ({
	title: NEW_EVENT_TITLE,
	start: date,
	end: date,
	summary: '',
	description: '',
	tags: [],
	style: DEFAULT_STYLE,
	attributes: parent
		? [{ id: parent.attributeId, type: 'parent_event', label: '', value: parent.parentId }]
		: []
});

/** UI state and the actions that change it. Business rules stay in the domain and on the server. */
export const createAppState = (api: Api) => {
	const state = $state({
		timelines: [] as Timeline[],
		currentId: null as string | null,
		events: [] as TimelineEvent[],
		selectedId: null as string | null,
		query: '',
		tags: [] as string[],
		viewport: null as Viewport | null,
		leftOpen: true,
		creatingTimeline: false,
		error: null as string | null,
		notice: null as string | null
	});

	const current = $derived(state.timelines.find((t) => t.id === state.currentId) ?? null);
	const selected = $derived(state.events.find((e) => e.id === state.selectedId) ?? null);
	const allTags = $derived(collectTags(state.events));
	const filtered = $derived(applyFilter(state.events, { query: state.query, tags: state.tags }));
	const visibleEvents = $derived(state.events.filter((e) => matchesTags(e, state.tags)));
	const searchMatches = $derived(
		state.query.trim() ? visibleEvents.filter((e) => matchesSearch(e, state.query)) : []
	);
	const filtering = $derived(state.query.trim() !== '' || state.tags.length > 0);
	const bounds = $derived(current ? timelineSpan(current) : null);

	const fail = (message: string) => {
		state.error = message;
	};

	const width = () => state.viewport?.width ?? DEFAULT_WIDTH;

	const fitDays = (startDay: number, endDay: number) => {
		if (bounds) state.viewport = fitRange({ startDay, endDay }, width(), bounds);
	};

	const fitAll = () => {
		const all = unionRange(state.events.map(eventSpan));
		const range = all ?? bounds;
		if (range) fitDays(range.startDay, range.endDay);
	};

	const loadTimelines = async () => {
		const result = await api.listTimelines();
		if (!result.ok) return fail(result.error);
		state.timelines = result.value;
	};

	const selectTimeline = async (id: string | null) => {
		state.currentId = id;
		state.selectedId = null;
		state.events = [];
		state.query = '';
		state.tags = [];
		state.viewport = null;
		if (!id) return;
		const result = await api.listEvents(id);
		if (!result.ok) return fail(result.error);
		state.events = result.value;
		fitAll();
	};

	const refreshTimeline = async (id: string) => {
		await loadTimelines();
		if (state.currentId === id) {
			const result = await api.listEvents(id);
			if (result.ok) state.events = result.value;
		}
	};

	const createTimeline = async (input: TimelineInput): Promise<boolean> => {
		const result = await api.createTimeline(input);
		if (!result.ok) return (fail(result.error), false);
		await loadTimelines();
		await selectTimeline(result.value.id);
		return true;
	};

	const deleteTimeline = async (id: string) => {
		const result = await api.deleteTimeline(id);
		if (!result.ok) return fail(result.error);
		if (state.currentId === id) await selectTimeline(null);
		await loadTimelines();
	};

	const createEvent = async (input: EventInput) => {
		if (!state.currentId) return;
		const result = await api.createEvent(state.currentId, input);
		if (!result.ok) return fail(result.error);
		state.events = [...state.events, result.value];
		state.selectedId = result.value.id;
	};

	const addEvent = (date: TimelineDate) => createEvent(newEventInput(date));

	/** Creates a sub-event on its parent's start date and opens it. */
	const createSubEvent = (parent: TimelineEvent, attributeId: string) =>
		createEvent(newEventInput(parent.start, { parentId: parent.id, attributeId }));

	/** Adds an event at the centre of the visible range with the given precision. */
	const addEventAtCenter = (precision: Precision) => {
		const v = state.viewport;
		if (v) return addEvent(fromDayNumber(Math.round((v.startDay + v.endDay) / 2), precision));
	};

	const saver = makeEventSaver({
		read: () => state.events,
		write: (events) => (state.events = events),
		send: (event) => api.updateEvent(event.id, toInput(event)),
		fail
	});

	/** Shows an edit at once and saves it; a rejected edit is reverted. */
	const saveEvent = (id: string, patch: Partial<TimelineEvent>): Promise<boolean> =>
		saver.update(id, patch);

	const deleteEvent = async (id: string) => {
		const result = await api.deleteEvent(id);
		if (!result.ok) return fail(result.error);
		if (state.selectedId === id) state.selectedId = null;
		if (state.currentId) await refreshTimeline(state.currentId);
	};

	const duplicateEvent = async (id: string) => {
		const result = await api.duplicateEvent(id);
		if (!result.ok) return fail(result.error);
		state.events = [...state.events, result.value];
		state.selectedId = result.value.id;
	};

	/** Selects an event and centres it in the view, zooming out if it is wider than the view. */
	const openEvent = (id: string) => {
		const event = state.events.find((e) => e.id === id);
		const v = state.viewport;
		if (!event) return;
		state.selectedId = id;
		if (!v || !bounds) return;
		const span = eventSpan(event);
		const half = (v.endDay - v.startDay) / 2;
		if (span.endDay - span.startDay > half * 2) return fitDays(span.startDay, span.endDay);
		const center = (span.startDay + span.endDay) / 2;
		state.viewport = clampViewport(
			{ ...v, startDay: center - half, endDay: center + half },
			bounds
		);
	};

	return {
		state,
		get current() {
			return current;
		},
		get selected() {
			return selected;
		},
		get allTags() {
			return allTags;
		},
		get filtered() {
			return filtered;
		},
		get visibleEvents() {
			return visibleEvents;
		},
		get searchMatches() {
			return searchMatches;
		},
		get filtering() {
			return filtering;
		},
		get bounds() {
			return bounds;
		},
		api,
		fail,
		fitAll,
		fitDays,
		loadTimelines,
		selectTimeline,
		refreshTimeline,
		createTimeline,
		deleteTimeline,
		addEvent,
		addEventAtCenter,
		saveEvent,
		createSubEvent,
		deleteEvent,
		duplicateEvent,
		openEvent
	};
};

export type AppState = ReturnType<typeof createAppState>;
