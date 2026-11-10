import { z } from 'zod';
import { validateHierarchy } from './hierarchy';
import {
	LEGACY_LINK_TYPE,
	chooseParents,
	describeDroppedLink,
	isLegacyLink,
	legacyEnd,
	upgradeAttributes
} from './legacy';
import {
	isUploadRef,
	uploadName,
	type Attribute,
	type Timeline,
	type TimelineEvent
} from './model';
import { eventsOutsideRange, validateTimelineRange } from './rules';
import { err, ok, type Result } from './result';
import {
	attributeSchema,
	dateSchema,
	describeZodError,
	durationSchema,
	MAX_SUMMARY_LENGTH,
	MAX_TITLE_LENGTH,
	eventFieldsSchema,
	styleSchema,
	tagSchema,
	timelineInputSchema,
	withOrderedDates
} from './schemas';

/** Version 1 stored a date plus a duration and "link to event" attributes. */
export const SCHEMA_VERSION = 2;
const LEGACY_SCHEMA_VERSION = 1;
export const ARCHIVE_JSON = 'timeline.json';
export const ARCHIVE_FILES_DIR = 'files/';

const archiveEventSchema = withOrderedDates(
	eventFieldsSchema.extend({ id: z.string().min(1), attributes: z.array(attributeSchema) })
);

export const archiveSchema = z.object({
	schemaVersion: z.literal(SCHEMA_VERSION),
	timeline: timelineInputSchema,
	events: z.array(archiveEventSchema)
});

const legacyArchiveSchema = z.object({
	schemaVersion: z.literal(LEGACY_SCHEMA_VERSION),
	timeline: timelineInputSchema,
	events: z.array(
		z.object({
			id: z.string().min(1),
			title: z.string().trim().min(1).max(MAX_TITLE_LENGTH),
			date: dateSchema,
			duration: durationSchema.nullable(),
			summary: z.string().max(MAX_SUMMARY_LENGTH),
			description: z.string().max(100000),
			tags: z.array(tagSchema).transform((tags) => [...new Set(tags)]),
			style: styleSchema,
			attributes: z.array(
				attributeSchema.extend({
					type: z.enum(['text', 'image', 'document', 'url', LEGACY_LINK_TYPE])
				})
			)
		})
	)
});

export type ArchiveDocument = z.infer<typeof archiveSchema>;
export type ArchiveEvent = z.infer<typeof archiveEventSchema>;

/** A document ready to import, plus anything changed while upgrading an older format. */
export type ParsedArchive = { readonly doc: ArchiveDocument; readonly notes: readonly string[] };

const toArchiveEvent = (e: TimelineEvent): ArchiveEvent => ({
	id: e.id,
	title: e.title,
	start: e.start,
	end: e.end,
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
	const hierarchy = validateHierarchy(doc.events);
	if (!hierarchy.ok) return hierarchy;
	const missing = archiveUploads(doc).find((name) => !files.has(name));
	return missing ? err(`The archive is missing the file "${missing}".`) : ok(doc);
};

const upgradeLegacyDocument = (legacy: z.infer<typeof legacyArchiveSchema>): ParsedArchive => {
	const { parents, dropped } = chooseParents(
		legacy.events.map((e) => ({ ...e, links: e.attributes.filter(isLegacyLink) }))
	);
	const events = legacy.events.map(({ date, duration, attributes, ...rest }) => ({
		...rest,
		start: date,
		end: legacyEnd(date, duration),
		attributes: upgradeAttributes(attributes, parents.get(rest.id))
	}));
	return {
		doc: { schemaVersion: SCHEMA_VERSION, timeline: legacy.timeline, events },
		notes: dropped.map(describeDroppedLink)
	};
};

const isLegacyVersion = (json: unknown): boolean =>
	typeof json === 'object' &&
	json !== null &&
	(json as { schemaVersion?: unknown }).schemaVersion === LEGACY_SCHEMA_VERSION;

const invalidJson = (error: z.ZodError) => err(`Invalid timeline.json: ${describeZodError(error)}`);

/** Reads the format the file says it uses, upgrading version 1 to the current one. */
const readVersion = (json: unknown): Result<ParsedArchive> => {
	if (isLegacyVersion(json)) {
		const legacy = legacyArchiveSchema.safeParse(json);
		return legacy.success ? ok(upgradeLegacyDocument(legacy.data)) : invalidJson(legacy.error);
	}
	const parsed = archiveSchema.safeParse(json);
	return parsed.success ? ok({ doc: parsed.data, notes: [] }) : invalidJson(parsed.error);
};

/** Validates parsed JSON, upgrading an older format, and checks every rule an import must satisfy. */
export const parseArchiveDocument = (
	json: unknown,
	files: ReadonlySet<string>
): Result<ParsedArchive> => {
	const read = readVersion(json);
	if (!read.ok) return read;
	const checked = checkDocument(read.value.doc, files);
	return checked.ok ? read : checked;
};

export type IdMaps = {
	readonly events: ReadonlyMap<string, string>;
	readonly uploads: ReadonlyMap<string, string>;
};

const remapAttribute = (a: Attribute, maps: IdMaps, newId: () => string): Attribute => {
	const id = newId();
	if (a.type === 'parent_event') return { ...a, id, value: maps.events.get(a.value) ?? a.value };
	if (isUploadRef(a.value)) {
		const name = maps.uploads.get(uploadName(a.value)) ?? uploadName(a.value);
		return { ...a, id, value: `upload:${name}` };
	}
	return { ...a, id };
};

/** Gives every event and attribute a new id and rewrites Parent Events and upload references. */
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
