import type { BackupListItem } from '../services/backups';
import type { UpdateOutcome } from '../services/timelines';
import type { PdfOptions } from '../services/pdfExport';
import type { Timeline, TimelineEvent } from '../domain/model';
import type { EventInput, TimelineInput } from '../domain/schemas';
import { err, ok, type Result } from '../domain/result';

/** Thin browser client for the JSON API. Every call returns a Result with a readable error. */
export type Fetch = typeof fetch;

const errorMessage = async (response: Response): Promise<string> => {
	try {
		const body = (await response.json()) as { error?: string };
		return body.error ?? `Request failed (${response.status}).`;
	} catch {
		return `Request failed (${response.status}).`;
	}
};

export const makeApi = (fetcher: Fetch) => {
	const call = async <T>(url: string, init?: RequestInit): Promise<Result<T>> => {
		try {
			const response = await fetcher(url, init);
			if (!response.ok) return err(await errorMessage(response));
			return ok((await response.json()) as T);
		} catch {
			return err('Could not reach the server. Check that the app is running.');
		}
	};
	const send = <T>(method: string, url: string, body?: unknown) =>
		call<T>(url, {
			method,
			headers: { 'content-type': 'application/json' },
			body: body === undefined ? undefined : JSON.stringify(body)
		});
	const download = async (url: string, init?: RequestInit): Promise<Result<Blob>> => {
		try {
			const response = await fetcher(url, init);
			return response.ok ? ok(await response.blob()) : err(await errorMessage(response));
		} catch {
			return err('Could not reach the server. Check that the app is running.');
		}
	};

	return {
		listTimelines: () => call<Timeline[]>('/api/timelines'),
		createTimeline: (input: TimelineInput) => send<Timeline>('POST', '/api/timelines', input),
		updateTimeline: (id: string, input: TimelineInput, confirm: boolean) =>
			send<UpdateOutcome>('PUT', `/api/timelines/${id}`, { ...input, confirm }),
		deleteTimeline: (id: string) => send<true>('DELETE', `/api/timelines/${id}`),
		listEvents: (timelineId: string) =>
			call<TimelineEvent[]>(`/api/timelines/${timelineId}/events`),
		createEvent: (timelineId: string, input: EventInput) =>
			send<TimelineEvent>('POST', `/api/timelines/${timelineId}/events`, input),
		updateEvent: (id: string, input: EventInput) =>
			send<TimelineEvent>('PUT', `/api/events/${id}`, input),
		deleteEvent: (id: string) => send<true>('DELETE', `/api/events/${id}`),
		deletePreview: (id: string) =>
			call<{ linksRemoved: number }>(`/api/events/${id}/delete-preview`),
		duplicateEvent: (id: string) => send<TimelineEvent>('POST', `/api/events/${id}/duplicate`),
		exportArchive: (timelineId: string) => download(`/api/timelines/${timelineId}/export`),
		exportPdf: (timelineId: string, options: PdfOptions) =>
			download(`/api/timelines/${timelineId}/pdf`, {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify(options)
			}),
		importArchive: (file: Blob) => call<Timeline>('/api/import', { method: 'POST', body: file }),
		listBackups: () => call<BackupListItem[]>('/api/backups'),
		runBackups: () => send<{ saved: number }>('POST', '/api/backups'),
		restoreBackup: (fileName: string) =>
			send<Timeline>('POST', '/api/backups/restore', { fileName }),
		upload: (file: File) =>
			call<{ ref: string }>(`/api/uploads?name=${encodeURIComponent(file.name)}`, {
				method: 'POST',
				body: file
			})
	};
};

export type Api = ReturnType<typeof makeApi>;

/** Starts a browser download for a blob. */
export const saveBlob = (blob: Blob, fileName: string): void => {
	const url = URL.createObjectURL(blob);
	const a = document.createElement('a');
	a.href = url;
	a.download = fileName;
	a.click();
	setTimeout(() => URL.revokeObjectURL(url), 1000);
};
