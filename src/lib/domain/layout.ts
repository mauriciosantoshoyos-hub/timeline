import { parentIdOf } from './hierarchy';
import { eventSpan, isMoment, type TimelineEvent } from './model';
import { dayToX, type Viewport } from './viewport';

/** Measures the rendered width of a label in pixels. Injected so layout stays pure. */
export type TextMeasurer = (text: string, font: string) => number;

export type PlacedEvent = {
	readonly event: TimelineEvent;
	readonly row: number;
	readonly x: number;
	/** Bar width in pixels; 0 for a single-moment event. */
	readonly barWidth: number;
	/** True when the label is drawn left of the marker because it would run off the right edge. */
	readonly labelLeft: boolean;
	/** True when a bar is wide enough to hold its label; otherwise the label follows the bar. */
	readonly labelInside: boolean;
	/** True for a sub-event whose Parent Event is shown; its label starts with a link icon. */
	readonly isSubEvent: boolean;
	/** Horizontal extent the event occupies, including its marker and label. */
	readonly left: number;
	readonly right: number;
};

export const MARKER_SIZE = 12;
export const LABEL_GAP = 4;
export const ROW_GAP_PX = 8;
/** Horizontal padding around a label drawn inside a bar. */
export const BAR_LABEL_PADDING = 7;
/** Width of the link icon before a sub-event's label, including its gap. */
export const LINK_ICON_WIDTH = 14;

const placeEvent = (
	event: TimelineEvent,
	isSubEvent: boolean,
	v: Viewport,
	measure: TextMeasurer
): Omit<PlacedEvent, 'row'> => {
	const span = eventSpan(event);
	const x = dayToX(v, span.startDay);
	const half = MARKER_SIZE / 2;
	const iconWidth = isSubEvent ? LINK_ICON_WIDTH : 0;
	const textWidth = measure(event.title, event.style.font) + iconWidth;
	const base = { event, x, isSubEvent };
	if (!isMoment(event)) {
		const barWidth = Math.max(dayToX(v, span.endDay) - x, MARKER_SIZE);
		const labelInside = textWidth + 2 * BAR_LABEL_PADDING <= barWidth;
		const right = labelInside ? x + barWidth : x + barWidth + LABEL_GAP + textWidth;
		return { ...base, barWidth, labelLeft: false, labelInside, left: x, right };
	}
	const labelWidth = LABEL_GAP + textWidth;
	const labelLeft = x + half + labelWidth > v.width && x - half - labelWidth >= 0;
	const point = { ...base, barWidth: 0, labelLeft, labelInside: false };
	if (labelLeft) return { ...point, left: x - half - labelWidth, right: x + half };
	return { ...point, left: x - half, right: x + half + labelWidth };
};

type Extent = Pick<PlacedEvent, 'left' | 'right'>;

const overlaps = (a: Extent, b: Extent): boolean =>
	a.left < b.right + ROW_GAP_PX && b.left < a.right + ROW_GAP_PX;

/** First row at or below `fromRow` with room for `extent`. */
const findRow = (rows: readonly Extent[][], extent: Extent, fromRow: number): number => {
	let row = fromRow;
	while (rows[row]?.some((taken) => overlaps(taken, extent))) row += 1;
	return row;
};

const byLeft = (a: Omit<PlacedEvent, 'row'>, b: Omit<PlacedEvent, 'row'>): number =>
	a.left - b.left || a.event.id.localeCompare(b.event.id);

/**
 * Stacks events into rows so no two markers, bars, or labels overlap. Top-level events are
 * packed greedily from the left; each sub-event goes in the first free row below its parent,
 * so it sits just beneath it whenever there is room.
 */
export const layoutEvents = (
	events: readonly TimelineEvent[],
	v: Viewport,
	measure: TextMeasurer
): PlacedEvent[] => {
	const shownIds = new Set(events.map((e) => e.id));
	const shownParent = (e: TimelineEvent) => {
		const parent = parentIdOf(e);
		return parent !== null && shownIds.has(parent) ? parent : null;
	};
	const items = events.map((e) => placeEvent(e, shownParent(e) !== null, v, measure)).sort(byLeft);
	const children = Map.groupBy(items, (item) => shownParent(item.event));
	const rows: Extent[][] = [];
	const placed: PlacedEvent[] = [];
	const placedIds = new Set<string>();
	const place = (item: Omit<PlacedEvent, 'row'>, fromRow: number) => {
		if (placedIds.has(item.event.id)) return;
		placedIds.add(item.event.id);
		const row = findRow(rows, item, fromRow);
		rows[row] = [...(rows[row] ?? []), item];
		placed.push({ ...item, row });
		for (const child of children.get(item.event.id) ?? []) place(child, row + 1);
	};
	for (const root of children.get(null) ?? []) place(root, 0);
	// Only a Parent Event loop leaves events unplaced; saves reject loops, but draw them anyway.
	for (const item of items) place(item, 0);
	return placed;
};

export const rowCount = (placed: readonly PlacedEvent[]): number =>
	placed.reduce((max, p) => Math.max(max, p.row + 1), 0);

/** Events at least partly inside the visible width, with some margin. */
export const inView = (placed: readonly PlacedEvent[], width: number, margin = 50): PlacedEvent[] =>
	placed.filter((p) => p.right >= -margin && p.left <= width + margin);
