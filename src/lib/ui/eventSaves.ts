import type { TimelineEvent } from '../domain/model';
import type { Result } from '../domain/result';

type Patch = Partial<TimelineEvent>;

type Deps = {
	read: () => readonly TimelineEvent[];
	write: (events: TimelineEvent[]) => void;
	send: (event: TimelineEvent) => Promise<Result<TimelineEvent>>;
	fail: (message: string) => void;
};

type Queue = { confirmed: TimelineEvent; patches: Patch[]; tail: Promise<unknown> };

const applyPatches = (event: TimelineEvent, patches: readonly Patch[]): TimelineEvent =>
	patches.reduce<TimelineEvent>((acc, patch) => ({ ...acc, ...patch }), event);

/**
 * Saves event edits one at a time per event. Edits show immediately; each save
 * sends only its own edit on top of the last copy the server accepted, so a
 * slow or rejected save never discards edits made while it was in flight.
 */
export const makeEventSaver = ({ read, write, send, fail }: Deps) => {
	const queues = new Map<string, Queue>();

	const show = (id: string, event: TimelineEvent) => {
		if (read().some((e) => e.id === id)) write(read().map((e) => (e.id === id ? event : e)));
	};

	const saveNext = async (id: string, queue: Queue, patch: Patch): Promise<boolean> => {
		const result = await send({ ...queue.confirmed, ...patch });
		queue.patches = queue.patches.filter((p) => p !== patch);
		if (result.ok) queue.confirmed = result.value;
		else fail(result.error);
		show(id, applyPatches(queue.confirmed, queue.patches));
		if (queue.patches.length === 0) queues.delete(id);
		return result.ok;
	};

	const update = (id: string, patch: Patch): Promise<boolean> => {
		const shown = read().find((e) => e.id === id);
		if (!shown) return Promise.resolve(false);
		const queue = queues.get(id) ?? { confirmed: shown, patches: [], tail: Promise.resolve() };
		queues.set(id, queue);
		queue.patches = [...queue.patches, patch];
		show(id, applyPatches(queue.confirmed, queue.patches));
		const saved = queue.tail.then(() => saveNext(id, queue, patch));
		queue.tail = saved;
		return saved;
	};

	return { update };
};
