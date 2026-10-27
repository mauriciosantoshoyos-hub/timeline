import { DEFAULT_STYLE } from '../domain/model';

/** Fonts offered for event labels. The generic names map to the app's own typefaces. */
export const EVENT_FONTS = ['sans-serif', 'serif', 'monospace', 'Georgia', 'Arial', 'Courier New'];

export const FONT_LABELS: Record<string, string> = {
	'sans-serif': 'Sans (Public Sans)',
	serif: 'Serif (Source Serif)',
	monospace: 'Monospace'
};

const STACKS: Record<string, string> = {
	'sans-serif': "'Public Sans Variable', ui-sans-serif, system-ui, sans-serif",
	serif: "'Source Serif 4 Variable', ui-serif, Georgia, serif",
	monospace: "ui-monospace, 'SF Mono', Menlo, Consolas, monospace"
};

/** CSS font-family for a stored event font. */
export const cssFont = (font: string): string =>
	STACKS[font] ?? `'${font.replace(/'/g, '')}', sans-serif`;

/**
 * Text colour for an event label. The stored default (dark ink) is treated as "automatic"
 * so labels stay readable in dark mode; any colour the user picked is used as is.
 */
export const labelColor = (textColor: string): string =>
	textColor.toLowerCase() === DEFAULT_STYLE.textColor ? 'var(--ink)' : textColor;

/** Preset swatches offered in the event style editor. */
export const SWATCHES = [
	'#b0492a',
	'#d48a1f',
	'#5f8a3a',
	'#2f7f7a',
	'#3b6fb6',
	'#6b54b0',
	'#a8457e',
	'#6f6a60'
];
