/** Minimal stroke icon set (24×24, Lucide-style geometry), so the UI needs no icon dependency. */
type Shape =
	| { d: string }
	| { c: readonly [number, number, number] }
	| { r: readonly [number, number, number, number, number] };

export const ICONS = {
	sidebar: [{ r: [3, 3, 18, 18, 2] }, { d: 'M9 3v18' }],
	search: [{ c: [11, 11, 7] }, { d: 'm20 20-3.5-3.5' }],
	plus: [{ d: 'M12 5v14M5 12h14' }],
	minus: [{ d: 'M5 12h14' }],
	x: [{ d: 'M18 6 6 18M6 6l12 12' }],
	sun: [
		{ c: [12, 12, 4] },
		{
			d: 'M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41'
		}
	],
	moon: [{ d: 'M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z' }],
	monitor: [{ r: [2, 3, 20, 14, 2] }, { d: 'M8 21h8M12 17v4' }],
	fit: [
		{
			d: 'M8 3H5a2 2 0 0 0-2 2v3M21 8V5a2 2 0 0 0-2-2h-3M3 16v3a2 2 0 0 0 2 2h3M16 21h3a2 2 0 0 0 2-2v-3'
		}
	],
	zoomIn: [{ c: [11, 11, 7] }, { d: 'm20 20-3.5-3.5M11 8v6M8 11h6' }],
	zoomOut: [{ c: [11, 11, 7] }, { d: 'm20 20-3.5-3.5M8 11h6' }],
	tag: [
		{
			d: 'M12.59 2.59A2 2 0 0 0 11.17 2H4a2 2 0 0 0-2 2v7.17a2 2 0 0 0 .59 1.42l8.7 8.7a2.43 2.43 0 0 0 3.42 0l6.58-6.58a2.43 2.43 0 0 0 0-3.42z'
		},
		{ c: [7.5, 7.5, 1] }
	],
	pencil: [
		{
			d: 'M21.17 6.81a1 1 0 0 0-3.99-3.99L3.84 16.17a2 2 0 0 0-.5.83l-1.32 4.35a.5.5 0 0 0 .62.62l4.35-1.32a2 2 0 0 0 .83-.5zM15 5l4 4'
		}
	],
	trash: [
		{
			d: 'M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M10 11v6M14 11v6'
		}
	],
	download: [{ d: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3' }],
	upload: [{ d: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12' }],
	file: [
		{
			d: 'M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7ZM14 2v4a2 2 0 0 0 2 2h4M16 13H8M16 17H8M10 9H8'
		}
	],
	history: [{ d: 'M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8M3 3v5h5M12 7v5l4 2' }],
	copy: [{ r: [8, 8, 14, 14, 2] }, { d: 'M4 16a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2' }],
	sliders: [{ d: 'M20 7h-9M14 17H5' }, { c: [17, 17, 3] }, { c: [7, 7, 3] }],
	type: [{ d: 'M4 7V4h16v3M9 20h6M12 4v16' }],
	chevronDown: [{ d: 'm6 9 6 6 6-6' }],
	chevronRight: [{ d: 'm9 18 6-6-6-6' }],
	arrowUp: [{ d: 'm5 12 7-7 7 7M12 19V5' }],
	arrowDown: [{ d: 'M12 5v14M19 12l-7 7-7-7' }],
	link: [
		{
			d: 'M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71'
		}
	],
	external: [{ d: 'M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6' }],
	image: [
		{ r: [3, 3, 18, 18, 2] },
		{ c: [9, 9, 2] },
		{ d: 'm21 15-3.09-3.09a2 2 0 0 0-2.82 0L6 21' }
	],
	calendar: [{ r: [3, 4, 18, 18, 2] }, { d: 'M16 2v4M8 2v4M3 10h18' }],
	reset: [{ d: 'M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8M3 3v5h5' }],
	check: [{ d: 'M20 6 9 17l-5-5' }],
	alert: [{ c: [12, 12, 10] }, { d: 'M12 8v4M12 16h.01' }],
	info: [{ c: [12, 12, 10] }, { d: 'M12 16v-4M12 8h.01' }],
	grip: [{ d: 'M9 5h.01M9 12h.01M9 19h.01M15 5h.01M15 12h.01M15 19h.01' }]
} satisfies Record<string, readonly Shape[]>;

export type IconName = keyof typeof ICONS;
export type IconShape = Shape;
