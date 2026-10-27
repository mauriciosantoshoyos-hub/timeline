import { z } from 'zod';
import {
	isUploadRef,
	uploadName,
	type Attribute,
	type Timeline,
	type TimelineEvent
} from './model';
import { eventsOutsideRange, validateEventLinks, validateTimelineRange } from './rules';
import { err, ok, type Result } from './result';
import {
	attributeSchema,
	describeZodError,
	eventInputSchema,
	timelineInputSchema
} from './schemas';

export const SCHEMA_VERSION = 1;
export const ARCHIVE_JSON = 'timeline.json';
export const ARCHIVE_FILES_DIR = 'files/';

const archiveEventSchema = eventInputSchema.extend({
	id: z.string().min(1),
	attributes: z.array(attributeSchema)
});

export const archiveSchema = z.object({
	schemaVersion: z.literal(SCHEMA_VERSION),
	timeline: timelineInputSchema,
	events: z.array(archiveEventSchema)
});

export type ArchiveDocument = z.infer<typeof archiveSchema>;
export type ArchiveEvent = z.infer<typeof archiveEventSchema>;

const toArchiveEvent = (e: TimelineEvent): ArchiveEvent => ({
	id: e.id,
	title: e.title,
	date: e.date,
	duration: e.duration,
	summary: e.summary,
	description: e.description,
	tags: [...e.tags],
	style: e.style,
	attributes: e.attributes.map((a) => ({ ...a }))
});

export const toArchiveDocument = (
	timeline: Timeline,
	events: readonly TimelineEvent[]
): ArchiveDocument => ({
	schemaVersion: SCHEMA_VERSION,
	timeline: { name: timeline.name, start: timeline.start, end: timeline.end },
	events: events.map(toArchiveEvent)
});

/** Upload names referenced anywhere in the document. */
export const archiveUploads = (doc: Pick<ArchiveDocument, 'events'>): string[] => [
	...new Set(
		doc.events
			.flatMap((e) => e.attributes)
			.filter((a) => isUploadRef(a.value))
			.map((a) => uploadName(a.value))
	)
];

const checkDocument = (
	doc: ArchiveDocument,
	files: ReadonlySet<string>
): Result<ArchiveDocument> => {
	const range = validateTimelineRange(doc.timeline);
	if (!range.ok) return range;
	const ids = new Set(doc.events.map((e) => e.id));
	if (ids.size !== doc.events.length) return err('Each event in the archive needs a unique id.');
	const outside = eventsOutsideRange(doc.events, doc.timeline);
	if (outside.length) return err(`Event "${outside[0].title}" falls outside the timeline range.`);
	const badLink = doc.events
		.map((e) => validateEventLinks(e.id, e.attributes, ids))
		.find((r) => !r.ok);
	if (badLink) return badLink;
	const missing = archiveUploads(doc).find((name) => !files.has(name));
	return missing ? err(`The archive is missing the file "${missing}".`) : ok(doc);
};

/** Validates parsed JSON and checks every rule an import must satisfy. */
export const parseArchiveDocument = (
	json: unknown,
	files: ReadonlySet<string>
): Result<ArchiveDocument> => {
	const parsed = archiveSchema.safeParse(json);
	if (!parsed.success) return err(`Invalid timeline.json: ${describeZodError(parsed.error)}`);
	return checkDocument(parsed.data, files);
};

export type IdMaps = {
	readonly events: ReadonlyMap<string, string>;
	readonly uploads: ReadonlyMap<string, string>;
};

const remapAttribute = (a: Attribute, maps: IdMaps, newId: () => string): Attribute => {
	const id = newId();
	if (a.type === 'event_link') return { ...a, id, value: maps.events.get(a.value) ?? a.value };
	if (isUploadRef(a.value)) {
		const name = maps.uploads.get(uploadName(a.value)) ?? uploadName(a.value);
		return { ...a, id, value: `upload:${name}` };
	}
	return { ...a, id };
};

/** Gives every event and attribute a new id and rewrites links and upload references. */
export const remapEvents = (
	events: readonly ArchiveEvent[],
	timelineId: string,
	maps: IdMaps,
	newId: () => string
): TimelineEvent[] =>
	events.map((e) => ({
		...e,
		id: maps.events.get(e.id) ?? e.id,
		timelineId,
		attributes: e.attributes.map((a) => remapAttribute(a, maps, newId))
	}));
