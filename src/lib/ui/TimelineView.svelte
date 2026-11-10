<script lang="ts">
	import { formatDate, formatDuration } from '../domain/dateFormat';
	import { compareDates, fromDayNumber, type TimelineDate } from '../domain/dates';
	import { draggedDate } from '../domain/drag';
	import { inView, layoutEvents, rowCount, type PlacedEvent } from '../domain/layout';
	import { eventSpan } from '../domain/model';
	import { approxStepDays, chooseStep, stepPrecision, ticks } from '../domain/ticks';
	import { clampViewport, panBy, pixelsPerDay, xToDay, zoomAt } from '../domain/viewport';
	import type { AppState } from './appState.svelte';
	import EventMarker from './EventMarker.svelte';
	import Icon from './Icon.svelte';
	import { makeCanvasMeasurer } from './measure';

	type Props = { app: AppState; scale?: number };
	let { app, scale = 1 }: Props = $props();

	// SVG geometry is in unscaled units; the whole drawing is scaled by `scale` via viewBox.
	const AXIS_Y = 40;
	const FIRST_ROW_Y = 74;
	const ROW_HEIGHT = 30;
	const MIN_ROWS = 4;
	const ZOOM_SPEED = 0.0015;
	const BUTTON_ZOOM = 1.6;
	const DRAG_THRESHOLD_PX = 3;

	let measure = $state(makeCanvasMeasurer());
	let stage = $state<HTMLDivElement | undefined>();
	let clientWidth = $state(0);
	let clientHeight = $state(0);
	type Hover = { id: string; x: number; y: number };
	type Drag = { id: string; startX: number; moved: boolean; date: TimelineDate | null };
	let hover = $state<Hover | null>(null);
	let drag = $state<Drag | null>(null);
	let pan = $state<{ lastX: number } | null>(null);
	let scrubbing = $state(false);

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
	const stepDays = $derived(viewport ? approxStepDays(chooseStep(viewport)) : 1);
	const height = $derived(
		Math.max(
			FIRST_ROW_Y + Math.max(rowCount(placed), MIN_ROWS) * ROW_HEIGHT + 24,
			Math.floor(clientHeight / scale)
		)
	);
	const hovered = $derived(hover ? app.state.events.find((e) => e.id === hover?.id) : undefined);

	/** Alternating era bands between ticks; parity comes from the tick's position in time so it doesn't flicker while panning. */
	const bands = $derived(
		viewport
			? tickList
					.map((t, i) => ({
						x: t.x,
						w: (tickList[i + 1]?.x ?? viewport.width) - t.x,
						odd: Math.abs(Math.round(t.day / stepDays)) % 2 === 1
					}))
					.filter((b) => b.odd)
			: []
	);

	// Overview strip: the whole timeline with the visible window.
	const overview = $derived.by(() => {
		const b = app.bounds;
		if (!b || !viewport) return null;
		const total = b.endDay - b.startDay;
		const pct = (day: number) => ((day - b.startDay) / total) * 100;
		return {
			left: Math.max(0, pct(viewport.startDay)),
			width: Math.min(100, pct(viewport.endDay)) - Math.max(0, pct(viewport.startDay)),
			marks: app.visibleEvents.map((e) => {
				const span = eventSpan(e);
				return {
					id: e.id,
					left: pct(span.startDay),
					width: Math.max(pct(span.endDay) - pct(span.startDay), 0),
					color: e.style.fillColor
				};
			})
		};
	});

	// Re-measure labels once the web fonts have loaded.
	$effect(() => {
		document.fonts?.ready.then(() => (measure = makeCanvasMeasurer()));
	});

	// Registered by hand because the wheel handler must call preventDefault (non-passive).
	$effect(() => {
		const el = stage;
		if (!el) return;
		el.addEventListener('wheel', onwheel, { passive: false });
		return () => el.removeEventListener('wheel', onwheel);
	});

	$effect(() => {
		if (!stage) return;
		const observer = new ResizeObserver(([entry]) => {
			clientWidth = entry.contentRect.width;
			clientHeight = entry.contentRect.height;
		});
		observer.observe(stage);
		return () => observer.disconnect();
	});

	// Logical width = physical width / scale, so a larger UI scale shows a larger drawing.
	$effect(() => {
		const width = clientWidth / scale;
		if (width <= 0) return;
		const v = app.state.viewport;
		if (v) {
			if (Math.abs(v.width - width) > 0.5) {
				const days = ((v.endDay - v.startDay) * width) / v.width;
				app.state.viewport = { ...v, endDay: v.startDay + days, width };
			}
		} else {
			app.state.viewport = { startDay: 0, endDay: 1, width };
			app.fitAll();
		}
	});

	const localX = (e: { clientX: number }): number =>
		(e.clientX - (stage?.getBoundingClientRect().left ?? 0)) / scale;

	const onwheel = (e: WheelEvent) => {
		if (!viewport || !app.bounds) return;
		e.preventDefault();
		// Horizontal trackpad swipes pan; vertical wheel zooms.
		if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
			app.state.viewport = panBy(viewport, -e.deltaX / scale, app.bounds);
			return;
		}
		app.state.viewport = zoomAt(viewport, Math.exp(-e.deltaY * ZOOM_SPEED), localX(e), app.bounds);
	};

	const zoomBy = (factor: number) => {
		if (!viewport || !app.bounds) return;
		app.state.viewport = zoomAt(viewport, factor, viewport.width / 2, app.bounds);
	};

	const onBackgroundDown = (e: PointerEvent) => {
		if (e.button !== 0) return;
		pan = { lastX: e.clientX };
		(e.currentTarget as Element).setPointerCapture?.(e.pointerId);
	};

	const onEventDown = (placedEvent: PlacedEvent, e: PointerEvent) => {
		if (e.button !== 0) return;
		e.stopPropagation();
		hover = null;
		drag = { id: placedEvent.event.id, startX: e.clientX, moved: false, date: null };
		stage?.setPointerCapture?.(e.pointerId);
	};

	const onpointermove = (e: PointerEvent) => {
		if (pan && viewport && app.bounds) {
			app.state.viewport = panBy(viewport, (e.clientX - pan.lastX) / scale, app.bounds);
			pan = { lastX: e.clientX };
		}
		if (drag && viewport && app.current) updateDrag(e.clientX);
	};

	const updateDrag = (clientX: number) => {
		const event = app.state.events.find((ev) => ev.id === drag?.id);
		if (!drag || !event || !viewport || !app.current) return;
		const dx = clientX - drag.startX;
		if (!drag.moved && Math.abs(dx) < DRAG_THRESHOLD_PX) return;
		const date = draggedDate(event, dx / scale / pixelsPerDay(viewport), app.current);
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
		else if (date && compareDates(date, event.date) !== 0) void app.moveEvent(event.id, date);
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
		if (drag || pan) return;
		const target = e.currentTarget as SVGGElement;
		const mark = target.querySelector('.mark') ?? target;
		const box = mark.getBoundingClientRect();
		const origin = stage?.getBoundingClientRect();
		hover = {
			id,
			x: box.left - (origin?.left ?? 0),
			y: box.bottom - (origin?.top ?? 0) + (stage?.scrollTop ?? 0) + 8
		};
	};

	// Overview scrubbing: centre the view on the clicked point and follow the pointer.
	const scrubTo = (e: PointerEvent) => {
		const b = app.bounds;
		const v = app.state.viewport;
		const el = e.currentTarget as HTMLElement;
		if (!b || !v) return;
		const box = el.getBoundingClientRect();
		const fraction = Math.min(Math.max((e.clientX - box.left) / box.width, 0), 1);
		const center = b.startDay + fraction * (b.endDay - b.startDay);
		const half = (v.endDay - v.startDay) / 2;
		app.state.viewport = clampViewport({ ...v, startDay: center - half, endDay: center + half }, b);
	};
</script>

<div class="view">
	<div
		class="stage scroll"
		bind:this={stage}
		role="application"
		aria-label="Timeline view"
		{onpointermove}
		{onpointerup}
		onpointercancel={onpointerup}
	>
		{#if viewport}
			<svg
				width={viewport.width * scale}
				height={height * scale}
				viewBox="0 0 {viewport.width} {height}"
				class:panning={pan !== null}
				class:dragging={drag?.moved}
			>
				<rect
					role="presentation"
					class="background"
					data-testid="timeline-background"
					width={viewport.width}
					{height}
					onpointerdown={onBackgroundDown}
					{ondblclick}
				/>
				<g class="bands" aria-hidden="true">
					{#each bands as band (band.x)}
						<rect x={band.x} y={AXIS_Y} width={band.w} height={height - AXIS_Y} />
					{/each}
				</g>
				<rect class="header" width={viewport.width} height={AXIS_Y} aria-hidden="true" />
				<g aria-hidden="true">
					{#each tickList as tick (tick.day)}
						<g class="tick" transform="translate({tick.x},0)">
							<line class="grid" y1={AXIS_Y} y2={height} />
							<line class="tick-mark" y1={AXIS_Y - 7} y2={AXIS_Y} />
							<text
								y={AXIS_Y - 15}
								text-anchor={tick.x < 40
									? 'start'
									: tick.x > viewport.width - 40
										? 'end'
										: 'middle'}>{tick.label}</text
							>
						</g>
					{/each}
				</g>
				<line class="axis" x1="0" x2={viewport.width} y1={AXIS_Y} y2={AXIS_Y} aria-hidden="true" />
				{#each visible as p (p.event.id)}
					<EventMarker
						placed={p}
						y={FIRST_ROW_Y + p.row * ROW_HEIGHT}
						axisY={AXIS_Y}
						selected={p.event.id === app.state.selectedId}
						highlighted={matchIds.has(p.event.id)}
						dimmed={searching && !matchIds.has(p.event.id)}
						dragging={drag?.moved === true && drag.id === p.event.id}
						onpointerdown={(e) => onEventDown(p, e)}
						onkeydown={(e) => onEventKey(p.event.id, e)}
						onhover={(h, e) => onhover(p.event.id, h, e)}
					/>
				{/each}
			</svg>
		{/if}
		{#if hover && hovered && !drag}
			<div
				class="tooltip"
				role="tooltip"
				style:left="min({hover.x}px, calc(100% - 18.75rem))"
				style:top="{hover.y}px"
			>
				<div class="tt-title">
					<span class="tt-dot" style:background={hovered.style.fillColor}></span>
					{hovered.title}
				</div>
				<div class="tt-when">
					{formatDate(hovered.date)}{hovered.duration?.amount
						? ` · ${formatDuration(hovered.duration)}`
						: ''}
				</div>
				{#if hovered.summary}<div class="tt-summary">{hovered.summary}</div>{/if}
				{#if hovered.tags.length}
					<div class="tt-tags">
						{#each hovered.tags as tag (tag)}<span>{tag}</span>{/each}
					</div>
				{/if}
			</div>
		{/if}
	</div>

	{#if drag?.date}
		<div class="drag-date" aria-live="polite">
			<Icon name="calendar" size="0.95em" />
			{formatDate(drag.date)}
		</div>
	{/if}

	{#if app.state.events.length === 0}
		<div class="empty">
			<div class="empty-card">
				<strong>This timeline is empty</strong>
				<span>Double-click anywhere on the timeline, or press <b>+ Event</b>, to add one.</span>
			</div>
		</div>
	{/if}

	<div class="zoom" role="toolbar" aria-label="Zoom">
		<button
			type="button"
			class="ghost icon sm"
			aria-label="Zoom out"
			title="Zoom out"
			onclick={() => zoomBy(1 / BUTTON_ZOOM)}
		>
			<Icon name="zoomOut" />
		</button>
		<button
			type="button"
			class="ghost icon sm"
			aria-label="Zoom in"
			title="Zoom in"
			onclick={() => zoomBy(BUTTON_ZOOM)}
		>
			<Icon name="zoomIn" />
		</button>
		<span class="zoom-sep"></span>
		<button
			type="button"
			class="ghost icon sm"
			aria-label="Fit all events"
			title="Fit all events"
			onclick={() => app.fitAll()}
		>
			<Icon name="fit" />
		</button>
	</div>

	{#if overview && app.current}
		<div class="overview">
			<span class="ov-label">{formatDate(app.current.start)}</span>
			<div
				class="ov-track"
				class:scrubbing
				role="slider"
				tabindex="0"
				aria-label="Timeline overview"
				aria-valuemin={0}
				aria-valuemax={100}
				aria-valuenow={Math.round(overview.left)}
				onpointerdown={(e) => {
					scrubbing = true;
					e.currentTarget.setPointerCapture(e.pointerId);
					scrubTo(e);
				}}
				onpointermove={(e) => scrubbing && scrubTo(e)}
				onpointerup={() => (scrubbing = false)}
				onpointercancel={() => (scrubbing = false)}
				onkeydown={(e) => {
					if (!viewport || !app.bounds) return;
					const step =
						(e.key === 'ArrowRight' ? -1 : e.key === 'ArrowLeft' ? 1 : 0) * viewport.width * 0.25;
					if (!step) return;
					e.preventDefault();
					app.state.viewport = panBy(viewport, step, app.bounds);
				}}
			>
				{#each overview.marks as m (m.id)}
					<span
						class="ov-mark"
						class:span={m.width > 0.3}
						style:left="{m.left}%"
						style:width={m.width > 0.3 ? `${m.width}%` : undefined}
						style:background={m.color}
					></span>
				{/each}
				<span
					class="ov-window"
					style:left="{overview.left}%"
					style:width="{Math.max(overview.width, 0.6)}%"
				></span>
			</div>
			<span class="ov-label end">{formatDate(app.current.end)}</span>
		</div>
	{/if}
</div>

<style>
	.view {
		position: relative;
		height: 100%;
		display: grid;
		grid-template-rows: minmax(0, 1fr) auto;
	}
	.stage {
		position: relative;
		overflow-x: hidden;
		overflow-y: auto;
		touch-action: none;
		user-select: none;
	}
	svg {
		display: block;
		cursor: grab;
	}
	svg.panning,
	svg.dragging {
		cursor: grabbing;
	}
	.background {
		fill: var(--canvas);
	}
	.bands rect {
		fill: var(--band);
	}
	.header {
		fill: var(--surface);
	}
	.axis {
		stroke: var(--line-strong);
		stroke-width: 1;
	}
	.grid {
		stroke: var(--grid);
		stroke-width: 1;
	}
	.tick-mark {
		stroke: var(--faint);
		stroke-width: 1;
	}
	.tick text {
		font-family: var(--font-ui);
		font-size: 11px;
		font-weight: 600;
		letter-spacing: 0.02em;
		fill: var(--muted);
		pointer-events: none;
		font-variant-numeric: tabular-nums;
	}

	.tooltip {
		position: absolute;
		z-index: 6;
		max-width: 18rem;
		padding: 0.6rem 0.75rem;
		background: var(--surface);
		border: 1px solid var(--line);
		border-radius: var(--radius);
		box-shadow: var(--shadow);
		pointer-events: none;
		animation: fade 120ms var(--ease);
	}
	.tt-title {
		display: flex;
		align-items: center;
		gap: 0.45rem;
		font-weight: 650;
		line-height: 1.3;
	}
	.tt-dot {
		width: 0.55rem;
		height: 0.55rem;
		border-radius: 50%;
		flex: none;
	}
	.tt-when {
		font-size: 0.75rem;
		color: var(--muted);
		margin-top: 0.15rem;
		font-variant-numeric: tabular-nums;
	}
	.tt-summary {
		margin-top: 0.4rem;
		font-size: 0.8125rem;
		color: var(--ink-2);
		line-height: 1.45;
	}
	.tt-tags {
		display: flex;
		flex-wrap: wrap;
		gap: 0.25rem;
		margin-top: 0.45rem;
	}
	.tt-tags span {
		font-size: 0.6875rem;
		font-weight: 600;
		padding: 0.05rem 0.4rem;
		border-radius: 999px;
		background: var(--surface-2);
		color: var(--ink-2);
		border: 1px solid var(--line);
	}
	@keyframes fade {
		from {
			opacity: 0;
			transform: translateY(-2px);
		}
	}

	.drag-date {
		position: absolute;
		top: 0.55rem;
		left: 50%;
		transform: translateX(-50%);
		display: flex;
		align-items: center;
		gap: 0.4rem;
		padding: 0.3rem 0.7rem;
		background: var(--accent);
		color: var(--accent-ink);
		border-radius: 999px;
		font-size: 0.8125rem;
		font-weight: 650;
		font-variant-numeric: tabular-nums;
		box-shadow: var(--shadow);
		pointer-events: none;
		z-index: 7;
	}

	.empty {
		position: absolute;
		inset: 0;
		display: grid;
		place-items: center;
		pointer-events: none;
	}
	.empty-card {
		display: grid;
		gap: 0.25rem;
		text-align: center;
		padding: 1rem 1.5rem;
		max-width: 22rem;
		background: color-mix(in srgb, var(--surface) 88%, transparent);
		backdrop-filter: blur(6px);
		border: 1px dashed var(--line-strong);
		border-radius: var(--radius-lg);
		color: var(--muted);
		font-size: 0.875rem;
	}
	.empty-card strong {
		color: var(--ink);
		font-family: var(--font-display);
		font-size: 1.05rem;
		font-weight: 600;
	}
	.empty-card b {
		color: var(--accent);
		font-weight: 600;
	}

	.zoom {
		position: absolute;
		right: 0.85rem;
		bottom: 3.6rem;
		display: flex;
		align-items: center;
		gap: 0.1rem;
		padding: 0.2rem;
		background: var(--surface);
		border: 1px solid var(--line);
		border-radius: var(--radius);
		box-shadow: var(--shadow);
		z-index: 5;
	}
	.zoom-sep {
		width: 1px;
		height: 1.1rem;
		background: var(--line);
		margin: 0 0.15rem;
	}

	.overview {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr) auto;
		align-items: center;
		gap: 0.75rem;
		padding: 0.55rem 0.9rem;
		background: var(--surface);
		border-top: 1px solid var(--line);
	}
	.ov-label {
		font-size: 0.6875rem;
		font-weight: 600;
		color: var(--muted);
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}
	.ov-track {
		position: relative;
		height: 1.6rem;
		border-radius: var(--radius-sm);
		background: var(--surface-2);
		border: 1px solid var(--line);
		cursor: pointer;
		overflow: hidden;
		touch-action: none;
	}
	.ov-track.scrubbing {
		cursor: grabbing;
	}
	.ov-mark {
		position: absolute;
		top: 30%;
		bottom: 30%;
		width: 2px;
		margin-left: -1px;
		border-radius: 1px;
		opacity: 0.85;
	}
	.ov-mark.span {
		margin-left: 0;
		opacity: 0.45;
		border-radius: 2px;
	}
	.ov-window {
		position: absolute;
		top: 0;
		bottom: 0;
		background: color-mix(in srgb, var(--accent) 12%, transparent);
		border: 1.5px solid var(--accent);
		border-radius: var(--radius-sm);
		pointer-events: none;
		min-width: 4px;
	}
</style>
