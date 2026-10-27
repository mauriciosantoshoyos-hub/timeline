import type { TextMeasurer } from '../domain/layout';
import { cssFont } from './fonts';

/** Must match the event label style in EventMarker.svelte. */
export const LABEL_FONT = '550 12.5px';
const FALLBACK_CHAR_WIDTH = 7.2;

/** Measures label widths with an offscreen canvas; falls back to an estimate when there is none. */
export const makeCanvasMeasurer = (): TextMeasurer => {
	const context =
		typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d');
	const cache = new Map<string, number>();
	return (text, font) => {
		const key = `${font}|${text}`;
		const cached = cache.get(key);
		if (cached !== undefined) return cached;
		if (!context) return text.length * FALLBACK_CHAR_WIDTH;
		context.font = `${LABEL_FONT} ${cssFont(font)}`;
		const width = context.measureText(text).width;
		cache.set(key, width);
		return width;
	};
};
