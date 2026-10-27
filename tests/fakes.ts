import type { BackupInfo } from '../src/lib/domain/backups';
import { parseBackupFileName } from '../src/lib/domain/backups';
import { eventUploads, type Timeline, type TimelineEvent } from '../src/lib/domain/model';
import { err, ok } from '../src/lib/domain/result';
import type {
	ArchiveCodec,
	BackupFiles,
	Clock,
	FileStore,
	IdGenerator,
	StoreChanges,
	TimelineStore
} from '../src/lib/services/deps';

export const makeFakeStore = (): TimelineStore & {
	timelines: Map<string, Timeline>;
	events: Map<string, TimelineEvent>;
	commits: StoreChanges[];
} => {
	const timelines = new Map<string, Timeline>();
	const events = new Map<string, TimelineEvent>();
	const commits: StoreChanges[] = [];
	return {
		timelines,
		events,
		commits,
		listTimelines: async () => [...timelines.values()].sort((a, b) => a.name.localeCompare(b.name)),
		getTimeline: async (id) => timelines.get(id) ?? null,
		listEvents: async (timelineId) =>
			[...events.values()].filter((e) => e.timelineId === timelineId),
		getEvent: async (id) => events.get(id) ?? null,
		usedUploads: async () => new Set([...events.values()].flatMap(eventUploads)),
		commit: async (changes) => {
			commits.push(changes);
			for (const id of changes.deleteTimelineIds ?? []) {
				timelines.delete(id);
				for (const e of [...events.values()]) if (e.timelineId === id) events.delete(e.id);
			}
			for (const id of changes.deleteEventIds ?? []) events.delete(id);
			for (const t of changes.timelines ?? []) timelines.set(t.id, t);
			for (const e of changes.events ?? []) events.set(e.id, e);
		}
	};
};

export const makeFakeFiles = (): FileStore & { data: Map<string, Uint8Array> } => {
	const data = new Map<string, Uint8Array>();
	return {
		data,
		write: async (name, bytes) => void data.set(name, bytes),
		read: async (name) => data.get(name) ?? null,
		remove: async (name) => void data.delete(name),
		list: async () => [...data.keys()]
	};
};

export const makeFakeBackups = (): BackupFiles & { data: Map<string, Uint8Array> } => {
	const files = makeFakeFiles();
	return {
		data: files.data,
		list: async () =>
			(await files.list()).map(parseBackupFileName).filter((b): b is BackupInfo => b !== null),
		write: files.write,
		read: files.read,
		remove: files.remove
	};
};

export const makeFakeClock = (
	start = 1000
): Clock & {
	advance(ms: number): void;
	tasks: { ms: number; task: () => void; stopped: boolean }[];
} => {
	const state = { now: start };
	const tasks: { ms: number; task: () => void; stopped: boolean }[] = [];
	return {
		tasks,
		now: () => state.now,
		advance: (ms) => {
			state.now += ms;
		},
		every: (ms, task) => {
			const entry = { ms, task, stopped: false };
			tasks.push(entry);
			return () => {
				entry.stopped = true;
			};
		}
	};
};

export const makeSeqIds = (prefix = 'id'): IdGenerator => {
	const state = { n: 0 };
	return () => `${prefix}${++state.n}`;
};

/** A JSON-based stand-in for the zip codec, so service tests don't depend on fflate. */
export const fakeCodec: ArchiveCodec = {
	pack: ({ json, files }) =>
		new TextEncoder().encode(
			JSON.stringify({ json, files: Object.fromEntries([...files].map(([k, v]) => [k, [...v]])) })
		),
	unpack: (bytes) => {
		try {
			const parsed = JSON.parse(new TextDecoder().decode(bytes));
			const files = new Map<string, Uint8Array>(
				Object.entries(parsed.files as Record<string, number[]>).map(([k, v]) => [
					k,
					new Uint8Array(v)
				])
			);
			return ok({ json: parsed.json as string, files });
		} catch {
			return err('not an archive');
		}
	}
};
