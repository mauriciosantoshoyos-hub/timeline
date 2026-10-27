import { formatDate, formatDuration } from './dateFormat';
import { hasDuration, type Timeline, type TimelineEvent } from './model';
import type { SortOrder } from './query';

/** A pdfmake document definition, kept as plain data. */
export type PdfContent = Record<string, unknown> | string;
export type PdfDocument = {
	readonly info: { title: string };
	readonly content: PdfContent[];
	readonly styles: Record<string, Record<string, unknown>>;
	readonly defaultStyle: Record<string, unknown>;
};

const SORT_LABELS: Record<string, string> = {
	'date:asc': 'date, oldest first',
	'date:desc': 'date, newest first',
	'title:asc': 'title, A–Z',
	'title:desc': 'title, Z–A'
};

/** Strips the most common markdown syntax so descriptions read cleanly as plain text. */
export const markdownToPlainText = (markdown: string): string =>
	markdown
		.replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
		.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
		.replace(/^#{1,6}\s+/gm, '')
		.replace(/(\*\*|__)(.*?)\1/g, '$2')
		.replace(/(\*|_)(.*?)\1/g, '$2')
		.replace(/`([^`]*)`/g, '$1')
		.trim();

const dateLine = (event: TimelineEvent): string =>
	hasDuration(event) && event.duration
		? `${formatDate(event.date)} · ${formatDuration(event.duration)}`
		: formatDate(event.date);

const optional = (text: string, style: string): PdfContent[] => (text ? [{ text, style }] : []);

const eventEntry = (event: TimelineEvent): PdfContent => ({
	stack: [
		{ text: event.title, style: 'title' },
		{ text: dateLine(event), style: 'meta' },
		...optional(event.tags.length ? `Tags: ${event.tags.join(', ')}` : '', 'meta'),
		...optional(event.summary, 'summary'),
		...optional(markdownToPlainText(event.description), 'body')
	],
	margin: [0, 0, 0, 14],
	unbreakable: false
});

export const buildPdfDocument = (
	timeline: Timeline,
	events: readonly TimelineEvent[],
	order: SortOrder
): PdfDocument => ({
	info: { title: timeline.name },
	content: [
		{ text: timeline.name, style: 'heading' },
		{
			text: `${formatDate(timeline.start)} – ${formatDate(timeline.end)} · ${events.length} events · sorted by ${SORT_LABELS[`${order.key}:${order.direction}`]}`,
			style: 'meta',
			margin: [0, 0, 0, 16]
		},
		...(events.length ? events.map(eventEntry) : [{ text: 'No events.', style: 'body' }])
	],
	styles: {
		heading: { fontSize: 20, bold: true, margin: [0, 0, 0, 4] },
		title: { fontSize: 13, bold: true },
		meta: { fontSize: 9, color: '#555555' },
		summary: { fontSize: 10, italics: true, margin: [0, 4, 0, 0] },
		body: { fontSize: 10, margin: [0, 4, 0, 0] }
	},
	defaultStyle: { font: 'Helvetica' }
});
