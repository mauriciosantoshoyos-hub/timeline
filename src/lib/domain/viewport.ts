import type { DayRange } from './model';

/** The visible slice of time mapped onto a pixel width. Days are fractional. */
export type Viewport = {
	readonly startDay: number;
	readonly endDay: number;
	readonly width: number;
};

export const MIN_VISIBLE_DAYS = 7;

export const daysVisible = (v: Viewport): number => v.endDay - v.startDay;
export const pixelsPerDay = (v: Viewport): number => v.width / daysVisible(v);
export const dayToX = (v: Viewport, day: number): number => (day - v.startDay) * pixelsPerDay(v);
export const xToDay = (v: Viewport, x: number): number => v.startDay + x / pixelsPerDay(v);

/** Keeps a viewport inside the timeline bounds without changing its size where possible. */
export const clampViewport = (v: Viewport, bounds: DayRange): Viewport => {
	const boundsDays = bounds.endDay - bounds.startDay;
	const span = Math.min(Math.max(daysVisible(v), MIN_VISIBLE_DAYS), boundsDays);
	const startDay = Math.min(Math.max(v.startDay, bounds.startDay), bounds.endDay - span);
	return { ...v, startDay, endDay: startDay + span };
};

/** Zooms by `factor` (>1 zooms in) keeping the day under pixel `anchorX` fixed. */
export const zoomAt = (v: Viewport, factor: number, anchorX: number, bounds: DayRange): Viewport => {
	const anchorDay = xToDay(v, anchorX);
	const span = daysVisible(v) / factor;
	const startDay = anchorDay - (anchorX / v.width) * span;
	return clampViewport({ ...v, startDay, endDay: startDay + span }, bounds);
};

/** Pans by a pixel distance; dragging right (positive dx) moves back in time. */
export const panBy = (v: Viewport, dx: number, bounds: DayRange): Viewport => {
	const shift = dx / pixelsPerDay(v);
	return clampViewport(
		{ ...v, startDay: v.startDay - shift, endDay: v.endDay - shift },
		bounds
	);
};

const FIT_PADDING = 0.05;

/** A viewport showing the given range with a little padding, clamped to the bounds. */
export const fitRange = (range: DayRange, width: number, bounds: DayRange): Viewport => {
	const span = Math.max(range.endDay - range.startDay, MIN_VISIBLE_DAYS);
	const pad = span * FIT_PADDING;
	const center = (range.startDay + range.endDay) / 2;
	const half = span / 2 + pad;
	return clampViewport({ startDay: center - half, endDay: center + half, width }, bounds);
};

/** The smallest range covering all spans, or null when there are none. */
export const unionRange = (spans: readonly DayRange[]): DayRange | null =>
	spans.length === 0
		? null
		: {
				startDay: Math.min(...spans.map((s) => s.startDay)),
				endDay: Math.max(...spans.map((s) => s.endDay))
			};
