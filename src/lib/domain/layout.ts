import { eventSpan, hasDuration, type TimelineEvent } from './model';
import { dayToX, type Viewport } from './viewport';

/** Measures the rendered width of a label in pixels. Injected so layout stays pure. */
export type TextMeasurer = (text: string, font: string) => number;

export type PlacedEvent = {
	readonly event: TimelineEvent;
	readonly row: number;
	readonly x: number;
	/** Bar width in pixels; 0 for a point event. */
	readonly barWidth: number;
	/** True when the label is drawn left of the marker because it would run off the right edge. */
	readonly labelLeft: boolean;
	/** True when a duration bar is wide enough to hold its label; otherwise the label follows the bar. */
	readonly labelInside: boolean;
	/** Horizontal extent the event occupies, including its marker and label. */
	readonly left: number;
	readonly right: number;
};

export const MARKER_SIZE = 12;
export const LABEL_GAP = 4;
export const ROW_GAP_PX = 8;
/** Horizontal padding around a label drawn inside a duration bar. */
export const BAR_LABEL_PADDING = 7;

const placeEvent = (
	event: TimelineEvent,
	v: Viewport,
	measure: TextMeasurer
): Omit<PlacedEvent, 'row'> => {
	const span = eventSpan(event);
	const x = dayToX(v, span.startDay);
	const half = MARKER_SIZE / 2;
	const textWidth = measure(event.title, event.style.font);
	if (hasDuration(event)) {
		const barWidth = Math.max(dayToX(v, span.endDay) - x, MARKER_SIZE);
		const labelInside = textWidth + 2 * BAR_LABEL_PADDING <= barWidth;
		const right = labelInside ? x + barWidth : x + barWidth + LABEL_GAP + textWidth;
		return { event, x, barWidth, labelLeft: false, labelInside, left: x, right };
	}
	const labelWidth = LABEL_GAP + textWidth;
	const labelLeft = x + half + labelWidth > v.width && x - half - labelWidth >= 0;
	const base = { event, x, barWidth: 0, labelLeft, labelInside: false };
	if (labelLeft) return { ...base, left: x - half - labelWidth, right: x + half };
	return { ...base, left: x - half, right: x + half + labelWidth };
};

/** First row whose last occupant ends before `left`. */
const findRow = (rowEnds: readonly number[], left: number): number => {
	const row = rowEnds.findIndex((end) => end + ROW_GAP_PX <= left);
	return row === -1 ? rowEnds.length : row;
};

/**
 * Stacks events into rows so no two markers, bars, or labels overlap.
 * Greedy interval packing over events sorted by their left edge.
 */
export const layoutEvents = (
	events: readonly TimelineEvent[],
	v: Viewport,
	measure: TextMeasurer
): PlacedEvent[] => {
	const placed = events
		.map((e) => placeEvent(e, v, measure))
		.sort((a, b) => a.left - b.left || a.event.id.localeCompare(b.event.id));
	const rowEnds: number[] = [];
	return placed.map((p) => {
		const row = findRow(rowEnds, p.left);
		rowEnds[row] = p.right;
		return { ...p, row };
	});
};

export const rowCount = (placed: readonly PlacedEvent[]): number =>
	placed.reduce((max, p) => Math.max(max, p.row + 1), 0);

/** Events at least partly inside the visible width, with some margin. */
export const inView = (placed: readonly PlacedEvent[], width: number, margin = 50): PlacedEvent[] =>
	placed.filter((p) => p.right >= -margin && p.left <= width + margin);
