import type { BackupInfo } from '../domain/backups';
import type { Timeline, TimelineEvent } from '../domain/model';
import type { Result } from '../domain/result';
import type { PdfDocument } from '../domain/pdf';

/** A batch of writes applied atomically. */
export type StoreChanges = {
	readonly timelines?: readonly Timeline[];
	readonly events?: readonly TimelineEvent[];
	readonly deleteEventIds?: readonly string[];
	readonly deleteTimelineIds?: readonly string[];
};

export type TimelineStore = {
	listTimelines(): Promise<Timeline[]>;
	getTimeline(id: string): Promise<Timeline | null>;
	listEvents(timelineId: string): Promise<TimelineEvent[]>;
	getEvent(id: string): Promise<TimelineEvent | null>;
	/** Upload names referenced by any attribute in any timeline. */
	usedUploads(): Promise<Set<string>>;
	commit(changes: StoreChanges): Promise<void>;
};

export type FileStore = {
	write(name: string, bytes: Uint8Array): Promise<void>;
	read(name: string): Promise<Uint8Array | null>;
	remove(name: string): Promise<void>;
	list(): Promise<string[]>;
};

export type BackupFiles = {
	list(): Promise<BackupInfo[]>;
	write(fileName: string, bytes: Uint8Array): Promise<void>;
	read(fileName: string): Promise<Uint8Array | null>;
	remove(fileName: string): Promise<void>;
};

export type ArchiveEntries = {
	readonly json: string;
	readonly files: ReadonlyMap<string, Uint8Array>;
};

export type ArchiveCodec = {
	pack(entries: ArchiveEntries): Uint8Array;
	unpack(bytes: Uint8Array): Result<ArchiveEntries>;
};

export type PdfRenderer = (doc: PdfDocument) => Promise<Uint8Array>;

export type Clock = {
	now(): number;
	/** Runs `task` every `ms` milliseconds; returns a function that stops it. */
	every(ms: number, task: () => void): () => void;
};

export type IdGenerator = () => string;
