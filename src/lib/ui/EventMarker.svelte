<script lang="ts">
	import type { PlacedEvent } from '../domain/layout';
	import { MARKER_SIZE } from '../domain/layout';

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
	const labelX = $derived(isBar ? placed.x + 6 : flip ? placed.x - half - 4 : placed.x + half + 4);
</script>

<g
	class="event"
	class:selected
	class:highlighted
	class:dimmed
	role="button"
	tabindex="0"
	aria-label={event.title}
	data-event-id={event.id}
	{onpointerdown}
	{onkeydown}
	onpointerenter={(e) => onhover(true, e)}
	onpointerleave={(e) => onhover(false, e)}
	onfocus={(e) => onhover(true, e)}
	onblur={(e) => onhover(false, e)}
>
	<line class="stem" x1={placed.x} x2={placed.x} y1={axisY} y2={y} />
	{#if isBar}
		<rect
			x={placed.x}
			y={y - half}
			width={placed.barWidth}
			height={MARKER_SIZE}
			rx="3"
			fill={event.style.fillColor}
		/>
	{:else if event.style.shape === 'circle'}
		<circle cx={placed.x} cy={y} r={half} fill={event.style.fillColor} />
	{:else if event.style.shape === 'square'}
		<rect
			x={placed.x - half}
			y={y - half}
			width={MARKER_SIZE}
			height={MARKER_SIZE}
			fill={event.style.fillColor}
		/>
	{:else if event.style.shape === 'diamond'}
		<polygon
			points="{placed.x},{y - half - 1} {placed.x + half + 1},{y} {placed.x},{y +
				half +
				1} {placed.x - half - 1},{y}"
			fill={event.style.fillColor}
		/>
	{:else}
		<rect
			x={placed.x - 2}
			y={y - half - 2}
			width="4"
			height={MARKER_SIZE + 4}
			fill={event.style.fillColor}
		/>
	{/if}
	<text
		x={labelX}
		y={y + 4}
		text-anchor={flip ? 'end' : 'start'}
		fill={event.style.textColor}
		style:font-family={event.style.font}>{event.title}</text
	>
</g>

<style>
	.event {
		cursor: grab;
		outline: none;
	}
	.event:active {
		cursor: grabbing;
	}
	.stem {
		stroke: #cbd5e1;
		stroke-dasharray: 2 3;
	}
	text {
		font-size: 12px;
		user-select: none;
		pointer-events: none;
	}
	.selected rect,
	.selected circle,
	.selected polygon,
	.event:focus-visible rect,
	.event:focus-visible circle,
	.event:focus-visible polygon {
		stroke: #111827;
		stroke-width: 2;
	}
	.highlighted text {
		font-weight: 700;
	}
	.highlighted rect,
	.highlighted circle,
	.highlighted polygon {
		stroke: #f59e0b;
		stroke-width: 3;
	}
	.dimmed {
		opacity: 0.3;
	}
</style>
