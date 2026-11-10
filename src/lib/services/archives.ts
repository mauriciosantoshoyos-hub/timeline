import {
	ARCHIVE_FILES_DIR,
	archiveUploads,
	parseArchiveDocument,
	remapEvents,
	toArchiveDocument,
	type ArchiveDocument
} from '../domain/archive';
import type { Timeline } from '../domain/model';
import { ok } from '../domain/result';
import type { ArchiveCodec, Clock, FileStore, IdGenerator, TimelineStore } from './deps';
import { asInvalid, invalid, notFound, type AppResult } from './errors';
import { storedUploadName } from './uploads';

/** The new timeline, plus anything changed while upgrading an archive from an older version. */
export type ImportedTimeline = { readonly timeline: Timeline; readonly notes: readonly string[] };

type Deps = {
	store: TimelineStore;
	files: FileStore;
	codec: ArchiveCodec;
	clock: Clock;
	newId: IdGenerator;
};

export type ExportedArchive = { readonly fileName: string; readonly bytes: Uint8Array };

export const archiveFileName = (name: string): string =>
	`${
		name
			.replace(/[^A-Za-z0-9 _-]/g, '')
			.trim()
			.replace(/\s+/g, '-') || 'timeline'
	}.zip`;

const parseJson = (text: string): AppResult<unknown> => {
	try {
		return ok(JSON.parse(text));
	} catch {
		return invalid('timeline.json is not valid JSON. Export the timeline again.');
	}
};

const filesInArchive = (files: ReadonlyMap<string, Uint8Array>): Map<string, Uint8Array> =>
	new Map(
		[...files]
			.filter(([path]) => path.startsWith(ARCHIVE_FILES_DIR))
			.map(([path, bytes]) => [path.slice(ARCHIVE_FILES_DIR.length), bytes])
	);

export const makeArchiveService = ({ store, files, codec, clock, newId }: Deps) => {
	const readUploads = async (doc: ArchiveDocument): Promise<AppResult<Map<string, Uint8Array>>> => {
		const entries = new Map<string, Uint8Array>();
		for (const name of archiveUploads(doc)) {
			const bytes = await files.read(name);
			if (!bytes) return invalid(`The uploaded file "${name}" is missing from the uploads folder.`);
			entries.set(`${ARCHIVE_FILES_DIR}${name}`, bytes);
		}
		return ok(entries);
	};

	const exportTimeline = async (timelineId: string): Promise<AppResult<ExportedArchive>> => {
		const timeline = await store.getTimeline(timelineId);
		if (!timeline) return notFound('Timeline');
		const doc = toArchiveDocument(timeline, await store.listEvents(timelineId));
		const uploads = await readUploads(doc);
		if (!uploads.ok) return uploads;
		const bytes = codec.pack({ json: JSON.stringify(doc, null, 2), files: uploads.value });
		return ok({ fileName: archiveFileName(timeline.name), bytes });
	};

	const readArchive = (bytes: Uint8Array) => {
		const entries = asInvalid(codec.unpack(bytes));
		if (!entries.ok) return entries;
		const uploads = filesInArchive(entries.value.files);
		const json = parseJson(entries.value.json);
		if (!json.ok) return json;
		const parsed = asInvalid(parseArchiveDocument(json.value, new Set(uploads.keys())));
		return parsed.ok ? ok({ ...parsed.value, uploads }) : parsed;
	};

	/** Validates the whole archive before saving anything, then creates a new timeline. */
	const importArchive = async (
		bytes: Uint8Array,
		rename?: (name: string) => string
	): Promise<AppResult<ImportedTimeline>> => {
		const read = readArchive(bytes);
		if (!read.ok) return read;
		const { doc, notes, uploads } = read.value;
		const eventIds = new Map(doc.events.map((e) => [e.id, newId()]));
		const uploadNames = new Map(archiveUploads(doc).map((n) => [n, storedUploadName(newId(), n)]));
		for (const [oldName, newName] of uploadNames) await files.write(newName, uploads.get(oldName)!);
		const now = clock.now();
		const name = rename ? rename(doc.timeline.name) : doc.timeline.name;
		const timeline: Timeline = {
			...doc.timeline,
			name,
			id: newId(),
			createdAt: now,
			updatedAt: now
		};
		const events = remapEvents(
			doc.events,
			timeline.id,
			{ events: eventIds, uploads: uploadNames },
			newId
		);
		await store.commit({ timelines: [timeline], events });
		return ok({ timeline, notes });
	};

	return { exportTimeline, importArchive };
};

export type ArchiveService = ReturnType<typeof makeArchiveService>;
