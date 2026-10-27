import { buildPdfDocument } from '../domain/pdf';
import { applyFilter, sortEvents, type EventFilter, type SortOrder } from '../domain/query';
import { ok } from '../domain/result';
import { z } from 'zod';
import type { PdfRenderer, TimelineStore } from './deps';
import { notFound, parseWith, type AppResult } from './errors';
import { archiveFileName } from './archives';

export const pdfOptionsSchema = z.object({
	sortKey: z.enum(['date', 'title']).default('date'),
	direction: z.enum(['asc', 'desc']).default('asc'),
	scope: z.enum(['filtered', 'all']).default('all'),
	query: z.string().default(''),
	tags: z.array(z.string()).default([])
});

export type PdfOptions = z.input<typeof pdfOptionsSchema>;

type Deps = { store: TimelineStore; render: PdfRenderer };

export const makePdfService = ({ store, render }: Deps) => {
	const exportPdf = async (
		timelineId: string,
		options: PdfOptions
	): Promise<AppResult<{ fileName: string; bytes: Uint8Array }>> => {
		const parsed = parseWith(pdfOptionsSchema, options);
		if (!parsed.ok) return parsed;
		const timeline = await store.getTimeline(timelineId);
		if (!timeline) return notFound('Timeline');
		const { sortKey, direction, scope, query, tags } = parsed.value;
		const all = await store.listEvents(timelineId);
		const filter: EventFilter = { query, tags };
		const order: SortOrder = { key: sortKey, direction };
		const events = sortEvents(scope === 'all' ? all : applyFilter(all, filter), order);
		const bytes = await render(buildPdfDocument(timeline, events, order));
		return ok({ fileName: archiveFileName(timeline.name).replace(/\.zip$/, '.pdf'), bytes });
	};
	return { exportPdf };
};

export type PdfService = ReturnType<typeof makePdfService>;
