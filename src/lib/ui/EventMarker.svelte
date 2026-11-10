<script lang="ts">
	import type { PlacedEvent } from '../domain/layout';
	import { BAR_LABEL_PADDING, LABEL_GAP, LINK_ICON_WIDTH, MARKER_SIZE } from '../domain/layout';
	import { cssFont, labelColor } from './fonts';
	import { ICONS } from './icons';

	type Props = {
		placed: PlacedEvent;
		y: number;
		axisY: number;
		selected: boolean;
		highlighted: boolean;
		dimmed: boolean;
		onpointerdown: (e: PointerEvent) => void;
		onkeydown: (e: KeyboardEvent) => void;
		onhover: (hovering: boolean, e: PointerEvent | FocusEvent) => void;
	};
	let {
		placed,
		y,
		axisY,
		selected,
		highlighted,
		dimmed,
		onpointerdown,
		onkeydown,
		onhover
	}: Props = $props();

	const event = $derived(placed.event);
	const half = MARKER_SIZE / 2;
	const isBar = $derived(placed.barWidth > 0);
	const flip = $derived(placed.labelLeft);
	const labelX = $derived(
		isBar
			? placed.labelInside
				? placed.x + BAR_LABEL_PADDING
				: placed.x + placed.barWidth + LABEL_GAP + 1
			: flip
				? placed.x - half - 5
				: placed.x + half + 5
	);
	const LINK_ICON_SIZE = 11;
	// A sub-event's label starts with a link icon; a label drawn leftwards ends with it instead.
	const iconSpace = $derived(placed.isSubEvent ? LINK_ICON_WIDTH : 0);
	const textX = $derived(flip ? labelX - iconSpace : labelX + iconSpace);
	const iconX = $derived(flip ? labelX - LINK_ICON_SIZE : labelX);
	const fill = $derived(event.style.fillColor);
	const ink = $derived(labelColor(event.style.textColor));
	const font = $derived(cssFont(event.style.font));
	const diamond = $derived(
		`${placed.x},${y - half - 1.5} ${placed.x + half + 1.5},${y} ${placed.x},${y + half + 1.5} ${placed.x - half - 1.5},${y}`
	);
</script>

<g
	class="event"
	class:selected
	class:highlighted
	class:dimmed
	role="button"
	tabindex="0"
	aria-label={event.title}
	aria-pressed={selected}
	data-event-id={event.id}
	style:--fill={fill}
	{onpointerdown}
	{onkeydown}
	onpointerenter={(e) => onhover(true, e)}
	onpointerleave={(e) => onhover(false, e)}
	onfocus={(e) => onhover(true, e)}
	onblur={(e) => onhover(false, e)}
>
	<line class="stem" x1={placed.x} x2={placed.x} y1={axisY} y2={y - half} />
	<circle class="axis-dot" cx={placed.x} cy={axisY} r="2.5" />
	{#if selected || highlighted}
		{#if isBar}
			<rect
				class="halo"
				x={placed.x - 4}
				y={y - half - 4}
				width={placed.barWidth + 8}
				height={MARKER_SIZE + 8}
				rx={half + 4}
			/>
		{:else}
			<circle class="halo" cx={placed.x} cy={y} r={half + 5} />
		{/if}
	{/if}
	<g class="mark">
		{#if isBar}
			<rect
				class="bar"
				x={placed.x}
				y={y - half}
				width={placed.barWidth}
				height={MARKER_SIZE}
				rx={half}
			/>
			<rect class="bar-cap" x={placed.x} y={y - half} width="3" height={MARKER_SIZE} rx="1.5" />
		{:else if event.style.shape === 'circle'}
			<circle class="shape" cx={placed.x} cy={y} r={half} />
		{:else if event.style.shape === 'square'}
			<rect
				class="shape"
				x={placed.x - half}
				y={y - half}
				width={MARKER_SIZE}
				height={MARKER_SIZE}
				rx="2.5"
			/>
		{:else if event.style.shape === 'diamond'}
			<polygon class="shape" points={diamond} />
		{:else}
			<rect
				class="shape"
				x={placed.x - 2}
				y={y - half - 3}
				width="4"
				height={MARKER_SIZE + 6}
				rx="2"
			/>
		{/if}
	</g>
	{#if placed.isSubEvent}
		<svg
			class="sub-link"
			data-testid="sub-event-link"
			x={iconX}
			y={y - LINK_ICON_SIZE / 2}
			width={LINK_ICON_SIZE}
			height={LINK_ICON_SIZE}
			viewBox="0 0 24 24"
			style:color={ink}
			aria-hidden="true"
		>
			{#each ICONS.link as shape, i (i)}<path d={shape.d} />{/each}
		</svg>
	{/if}
	<text
		x={textX}
		y={y + 4.3}
		text-anchor={flip ? 'end' : 'start'}
		class:on-bar={isBar && placed.labelInside}
		style:fill={ink}
		style:font-family={font}>{event.title}</text
	>
</g>

<style>
	.event {
		cursor: pointer;
		outline: none;
		transition: opacity 150ms var(--ease);
	}
	.sub-link {
		fill: none;
		stroke: currentColor;
		stroke-width: 2.4;
		stroke-linecap: round;
		stroke-linejoin: round;
		pointer-events: none;
	}
	.stem {
		stroke: var(--line-strong);
		stroke-width: 1;
		stroke-dasharray: 1.5 3;
		transition: stroke 120ms var(--ease);
	}
	.axis-dot {
		fill: var(--line-strong);
	}
	.event:hover .stem,
	.selected .stem,
	.event:focus-visible .stem {
		stroke: var(--fill);
		stroke-dasharray: none;
	}
	.event:hover .axis-dot,
	.selected .axis-dot,
	.event:focus-visible .axis-dot {
		fill: var(--fill);
	}
	.shape {
		fill: var(--fill);
		stroke: var(--canvas);
		stroke-width: 2;
		paint-order: stroke;
		transition: transform 120ms var(--ease);
	}
	.bar {
		fill: color-mix(in srgb, var(--fill) 22%, var(--canvas));
		stroke: color-mix(in srgb, var(--fill) 70%, var(--canvas));
		stroke-width: 1;
	}
	.bar-cap {
		fill: var(--fill);
	}
	.halo {
		fill: none;
		stroke: var(--fill);
		stroke-width: 2;
		opacity: 0.55;
	}
	.highlighted .halo {
		stroke: var(--highlight);
		stroke-width: 3;
		opacity: 0.9;
	}
	.selected .halo {
		stroke: var(--fill);
		opacity: 0.75;
	}
	.event:hover .shape,
	.event:focus-visible .shape {
		filter: brightness(1.08);
	}
	.event:focus-visible .mark {
		outline: none;
	}
	.event:focus-visible .halo,
	.event:focus-visible .shape {
		stroke: var(--focus);
	}
	text {
		font-size: 12.5px;
		font-weight: 550;
		user-select: none;
		pointer-events: none;
		paint-order: stroke;
		stroke: var(--canvas);
		stroke-width: 3.5px;
		stroke-linejoin: round;
	}
	text.on-bar {
		stroke: none;
	}
	.selected text,
	.highlighted text {
		font-weight: 700;
	}
	.dimmed {
		opacity: 0.22;
	}
</style>
