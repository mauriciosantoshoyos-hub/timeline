<script lang="ts">
	import { formatDate, formatDuration } from '../domain/dateFormat';
	import { compareDates, fromDayNumber, type TimelineDate } from '../domain/dates';
	import { draggedDate } from '../domain/drag';
	import { inView, layoutEvents, rowCount, type PlacedEvent } from '../domain/layout';
	import { chooseStep, stepPrecision, ticks } from '../domain/ticks';
	import { panBy, pixelsPerDay, xToDay, zoomAt } from '../domain/viewport';
	import type { AppState } from './appState.svelte';
	import EventMarker from './EventMarker.svelte';
	import { makeCanvasMeasurer } from './measure';

	type Props = { app: AppState };
	let { app }: Props = $props();

	const AXIS_Y = 36;
	const FIRST_ROW_Y = 64;
	const ROW_HEIGHT = 26;
	const ZOOM_SPEED = 0.0015;
	const DRAG_THRESHOLD_PX = 3;

	const measure = makeCanvasMeasurer();
	let container = $state<HTMLDivElement | undefined>();
	type Hover = { id: string; x: number; y: number };
	type Drag = { id: string; startX: number; moved: boolean; date: TimelineDate | null };
	let hover = $state<Hover | null>(null);
	let drag = $state<Drag | null>(null);
	let pan = $state<{ lastX: number } | null>(null);

	const viewport = $derived(app.state.viewport);
	const matchIds = $derived(new Set(app.searchMatches.map((e) => e.id)));
	const searching = $derived(app.state.query.trim() !== '');
	const dragPreview = $derived(drag?.date ? { id: drag.id, date: drag.date } : null);
	const shown = $derived(
		dragPreview
			? app.visibleEvents.map((e) =>
					e.id === dragPreview.id ? { ...e, date: dragPreview.date } : e
				)
			: app.visibleEvents
	);
	const placed = $derived(viewport ? layoutEvents(shown, viewport, measure) : []);
	const visible = $derived(viewport ? inView(placed, viewport.width) : []);
	const tickList = $derived(viewport ? ticks(viewport) : []);
	const height = $derived(FIRST_ROW_Y + Math.max(rowCount(placed), 3) * ROW_HEIGHT + 20);
	const hovered = $derived(hover ? app.state.events.find((e) => e.id === hover?.id) : undefined);

	// Registered by hand because the wheel handler must call preventDefault (non-passive).
	$effect(() => {
		const el = container;
		if (!el) return;
		el.addEventListener('wheel', onwheel, { passive: false });
		return () => el.removeEventListener('wheel', onwheel);
	});

	$effect(() => {
		if (!container) return;
		const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
		observer.observe(container);
		return () => observer.disconnect();
	});

	const setWidth = (width: number) => {
		if (width <= 0) return;
		const v = app.state.viewport;
		if (v) app.state.viewport = { ...v, width };
		else {
			app.state.viewport = { startDay: 0, endDay: 1, width };
			app.fitAll();
		}
	};

	const localX = (e: { clientX: number }): number =>
		e.clientX - (container?.getBoundingClientRect().left ?? 0);

	const onwheel = (e: WheelEvent) => {
		if (!viewport || !app.bounds) return;
		e.preventDefault();
		app.state.viewport = zoomAt(viewport, Math.exp(-e.deltaY * ZOOM_SPEED), localX(e), app.bounds);
	};

	const onBackgroundDown = (e: PointerEvent) => {
		if (e.button !== 0) return;
		pan = { lastX: e.clientX };
		(e.currentTarget as Element).setPointerCapture?.(e.pointerId);
	};

	const onEventDown = (placedEvent: PlacedEvent, e: PointerEvent) => {
		if (e.button !== 0) return;
		e.stopPropagation();
		drag = { id: placedEvent.event.id, startX: e.clientX, moved: false, date: null };
		container?.setPointerCapture?.(e.pointerId);
	};

	const onpointermove = (e: PointerEvent) => {
		if (pan && viewport && app.bounds) {
			app.state.viewport = panBy(viewport, e.clientX - pan.lastX, app.bounds);
			pan = { lastX: e.clientX };
		}
		if (drag && viewport && app.current) updateDrag(e.clientX);
	};

	const updateDrag = (clientX: number) => {
		const event = app.state.events.find((ev) => ev.id === drag?.id);
		if (!drag || !event || !viewport || !app.current) return;
		const dx = clientX - drag.startX;
		if (!drag.moved && Math.abs(dx) < DRAG_THRESHOLD_PX) return;
		const date = draggedDate(event, dx / pixelsPerDay(viewport), app.current);
		drag = { ...drag, moved: true, date: date ?? drag.date };
	};

	const onpointerup = () => {
		pan = null;
		if (!drag) return;
		const { id, moved, date } = drag;
		drag = null;
		const event = app.state.events.find((e) => e.id === id);
		if (!event) return;
		if (!moved) app.state.selectedId = id;
		else if (date && compareDates(date, event.date) !== 0) void app.moveEvent(event, date);
	};

	const ondblclick = (e: MouseEvent) => {
		if (!viewport) return;
		if (!app.bounds) return;
		const precision = stepPrecision(chooseStep(viewport));
		const { startDay, endDay } = app.bounds;
		const clicked = Math.min(
			Math.max(Math.round(xToDay(viewport, localX(e))), startDay),
			Math.floor(endDay) - 1
		);
		void app.addEvent(fromDayNumber(clicked, precision));
	};

	const onEventKey = (id: string, e: KeyboardEvent) => {
		if (e.key === 'Enter' || e.key === ' ') {
			e.preventDefault();
			app.state.selectedId = id;
		}
	};

	const onhover = (id: string, hovering: boolean, e: PointerEvent | FocusEvent) => {
		if (!hovering) return void (hover = hover?.id === id ? null : hover);
		const target = e.currentTarget as Element;
		const box = target.getBoundingClientRect();
		const origin = container?.getBoundingClientRect();
		hover = { id, x: box.left - (origin?.left ?? 0), y: box.bottom - (origin?.top ?? 0) + 4 };
	};
</script>

<div
	class="view"
	bind:this={container}
	role="application"
	aria-label="Timeline view"
	{onpointermove}
	{onpointerup}
	onpointercancel={onpointerup}
>
	{#if viewport}
		<svg width={viewport.width} {height} class:panning={pan !== null}>
			<rect
				role="presentation"
				class="background"
				data-testid="timeline-background"
				width={viewport.width}
				{height}
				onpointerdown={onBackgroundDown}
				{ondblclick}
			/>
			<line class="axis" x1="0" x2={viewport.width} y1={AXIS_Y} y2={AXIS_Y} />
			{#each tickList as tick (tick.day)}
				<g class="tick" transform="translate({tick.x},0)">
					<line y1={AXIS_Y - 6} y2={height} class="grid" />
					<text
						y={AXIS_Y - 10}
						text-anchor={tick.x < 40 ? 'start' : tick.x > viewport.width - 40 ? 'end' : 'middle'}
						>{tick.label}</text
					>
				</g>
			{/each}
			{#each visible as p (p.event.id)}
				<EventMarker
					placed={p}
					y={FIRST_ROW_Y + p.row * ROW_HEIGHT}
					axisY={AXIS_Y}
					selected={p.event.id === app.state.selectedId}
					highlighted={matchIds.has(p.event.id)}
					dimmed={searching && !matchIds.has(p.event.id)}
					onpointerdown={(e) => onEventDown(p, e)}
					onkeydown={(e) => onEventKey(p.event.id, e)}
					onhover={(h, e) => onhover(p.event.id, h, e)}
				/>
			{/each}
		</svg>
	{/if}
	{#if hover && hovered && !drag}
		<div class="tooltip" role="tooltip" style:left="{hover.x}px" style:top="{hover.y}px">
			<strong>{hovered.title}</strong>
			<div class="when">
				{formatDate(hovered.date)}{hovered.duration?.amount
					? ` · ${formatDuration(hovered.duration)}`
					: ''}
			</div>
			{#if hovered.summary}<div>{hovered.summary}</div>{/if}
		</div>
	{/if}
	{#if drag?.date}
		<div class="drag-date" aria-live="polite">{formatDate(drag.date)}</div>
	{/if}
	{#if app.state.events.length === 0}
		<p class="empty">Double-click the timeline or press “+” to add your first event.</p>
	{/if}
</div>

<style>
	.view {
		position: relative;
		overflow-x: hidden;
		overflow-y: auto;
		height: 100%;
		touch-action: none;
		user-select: none;
	}
	svg {
		display: block;
		cursor: grab;
	}
	svg.panning {
		cursor: grabbing;
	}
	.background {
		fill: #ffffff;
	}
	.axis {
		stroke: #334155;
		stroke-width: 2;
	}
	.grid {
		stroke: #f1f5f9;
	}
	.tick text {
		font-size: 11px;
		fill: #475569;
		pointer-events: none;
	}
	.tooltip {
		position: absolute;
		background: #111827;
		color: #f9fafb;
		padding: 6px 10px;
		border-radius: 6px;
		font-size: 12px;
		max-width: 280px;
		pointer-events: none;
		z-index: 5;
	}
	.tooltip .when {
		opacity: 0.75;
		margin-bottom: 2px;
	}
	.drag-date {
		position: absolute;
		top: 4px;
		right: 8px;
		background: #1d4ed8;
		color: white;
		padding: 2px 8px;
		border-radius: 4px;
		font-size: 12px;
	}
	.empty {
		position: absolute;
		top: 50%;
		width: 100%;
		text-align: center;
		color: #64748b;
		pointer-events: none;
	}
</style>
