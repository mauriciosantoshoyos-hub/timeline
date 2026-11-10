<script lang="ts">
	import { formatDate } from '../domain/dateFormat';
	import { fromDayNumber, toDayNumber, toEndDayNumber, type TimelineDate } from '../domain/dates';
	import { chooseStep, stepPrecision } from '../domain/ticks';
	import type { AppState } from './appState.svelte';
	import DateInput from './DateInput.svelte';
	import DisplayMenu from './DisplayMenu.svelte';
	import Icon from './Icon.svelte';
	import Popover from './Popover.svelte';
	import type { Settings } from './settings.svelte';

	let {
		app,
		settings,
		authenticationRequired = false
	}: {
		app: AppState;
		settings: Settings;
		authenticationRequired?: boolean;
	} = $props();

	let from = $state<TimelineDate | null>(null);
	let to = $state<TimelineDate | null>(null);
	let showResults = $state(false);
	let active = $state(0);
	let searchInput: HTMLInputElement | undefined = $state();

	// Reset the range inputs whenever another timeline is opened.
	$effect(() => {
		from = app.current?.start ?? null;
		to = app.current?.end ?? null;
	});

	$effect(() => {
		void app.state.query;
		active = 0;
	});

	const visibleRange = $derived.by(() => {
		const v = app.state.viewport;
		if (!v || !app.current) return '';
		const precision = stepPrecision(chooseStep(v));
		const start = formatDate(fromDayNumber(Math.round(v.startDay), precision));
		const end = formatDate(fromDayNumber(Math.round(v.endDay) - 1, precision));
		return start === end ? start : `${start} – ${end}`;
	});

	const zoomToRange = () => {
		if (!from || !to) return;
		const startDay = toDayNumber(from);
		const endDay = toEndDayNumber(to);
		if (startDay < endDay) app.fitDays(startDay, endDay);
		else app.fail('The “from” date must come before the “to” date.');
	};

	const toggleTag = (tag: string) => {
		const tags = app.state.tags;
		app.state.tags = tags.includes(tag) ? tags.filter((t) => t !== tag) : [...tags, tag];
	};

	const add = () => {
		const v = app.state.viewport;
		if (v) void app.addEventAtCenter(stepPrecision(chooseStep(v)));
	};

	const jump = (id: string) => {
		showResults = false;
		app.openEvent(id);
	};

	const onSearchKey = (e: KeyboardEvent) => {
		const matches = app.searchMatches;
		if (e.key === 'Escape') {
			if (app.state.query) app.state.query = '';
			else searchInput?.blur();
			showResults = false;
		} else if (e.key === 'ArrowDown') {
			e.preventDefault();
			showResults = true;
			active = Math.min(active + 1, matches.length - 1);
		} else if (e.key === 'ArrowUp') {
			e.preventDefault();
			active = Math.max(active - 1, 0);
		} else if (e.key === 'Enter' && matches[active]) {
			jump(matches[active].id);
		}
	};

	const onGlobalKey = (e: KeyboardEvent) => {
		const target = e.target as HTMLElement;
		const typing = target.closest('input, textarea, select, [contenteditable]');
		if (e.key === '/' && !typing && app.current) {
			e.preventDefault();
			searchInput?.focus();
		}
	};
</script>

<svelte:window onkeydown={onGlobalKey} />

<header class="topbar">
	<div class="lead">
		<button
			type="button"
			class="ghost icon"
			aria-label="Toggle timelines panel"
			aria-pressed={app.state.leftOpen}
			title="Toggle sidebar"
			onclick={() => (app.state.leftOpen = !app.state.leftOpen)}
		>
			<Icon name="sidebar" size="1.15em" />
		</button>
		{#if app.current}
			<div class="heading">
				<h1>{app.current.name}</h1>
				<span class="sub">{formatDate(app.current.start)} – {formatDate(app.current.end)}</span>
			</div>
		{:else}
			<div class="heading"><h1>Timeline</h1></div>
		{/if}
	</div>

	{#if app.current}
		<div class="tools">
			<div class="search" class:has-value={app.state.query !== ''}>
				<span class="search-icon"><Icon name="search" /></span>
				<input
					bind:this={searchInput}
					type="search"
					placeholder="Search events"
					aria-label="Search"
					autocomplete="off"
					bind:value={app.state.query}
					onfocus={() => (showResults = true)}
					onblur={() => setTimeout(() => (showResults = false), 150)}
					onkeydown={onSearchKey}
				/>
				{#if app.state.query}
					<button
						type="button"
						class="clear"
						aria-label="Clear search"
						onclick={() => ((app.state.query = ''), searchInput?.focus())}
					>
						<Icon name="x" size="0.9em" />
					</button>
				{:else}
					<kbd class="slash">/</kbd>
				{/if}
				{#if showResults && app.state.query.trim()}
					<ul class="results scroll" role="listbox" aria-label="Search results">
						<li class="results-head eyebrow">
							{app.searchMatches.length}
							{app.searchMatches.length === 1 ? 'match' : 'matches'}
						</li>
						{#each app.searchMatches as match, i (match.id)}
							<li role="option" aria-selected={i === active}>
								<button
									type="button"
									class:active={i === active}
									onpointerenter={() => (active = i)}
									onclick={() => jump(match.id)}
								>
									<span class="dot" style:background={match.style.fillColor}></span>
									<span class="r-title">{match.title}</span>
									<span class="r-date">{formatDate(match.start)}</span>
								</button>
							</li>
						{:else}
							<li class="none">No matching events</li>
						{/each}
					</ul>
				{/if}
			</div>

			<Popover
				label="Filter by tag"
				triggerClass="chip-button {app.state.tags.length ? 'filtering' : ''}"
				width="15rem"
			>
				{#snippet trigger()}
					<Icon name="tag" />
					<span>Tags</span>
					{#if app.state.tags.length}<span class="count">{app.state.tags.length}</span>{/if}
					<Icon name="chevronDown" size="0.9em" />
				{/snippet}
				{#snippet content()}
					<div class="tag-menu">
						<div class="menu-head">
							<span class="eyebrow">Show events tagged</span>
							{#if app.state.tags.length}
								<button type="button" class="link" onclick={() => (app.state.tags = [])}
									>Clear</button
								>
							{/if}
						</div>
						<div class="tag-list scroll">
							{#each app.allTags as tag (tag)}
								<label class="tag-option">
									<input
										type="checkbox"
										checked={app.state.tags.includes(tag)}
										onchange={() => toggleTag(tag)}
									/>
									<span>{tag}</span>
								</label>
							{:else}
								<p class="none">No tags yet. Add tags to an event in its details panel.</p>
							{/each}
						</div>
					</div>
				{/snippet}
			</Popover>

			<Popover label="Visible range" triggerClass="chip-button range-button" width="21rem">
				{#snippet trigger()}
					<Icon name="calendar" />
					<span class="range-text">{visibleRange}</span>
					<Icon name="chevronDown" size="0.9em" />
				{/snippet}
				{#snippet content(close)}
					<div class="range-menu">
						<span class="eyebrow">Show dates</span>
						{#if from && to}
							<div class="range-field">
								<span>From</span>
								<DateInput label="From" value={from} onchange={(d) => (from = d)} />
							</div>
							<div class="range-field">
								<span>To</span>
								<DateInput label="To" value={to} onchange={(d) => (to = d)} />
							</div>
						{/if}
						<div class="range-actions">
							<button type="button" onclick={() => (app.fitAll(), close())}>
								<Icon name="fit" /> Fit all events
							</button>
							<button type="button" class="primary" onclick={() => (zoomToRange(), close())}>
								Show range
							</button>
						</div>
					</div>
				{/snippet}
			</Popover>
		</div>
	{/if}

	<div class="trail">
		{#if app.current}
			<button
				type="button"
				class="primary add"
				aria-label="Add event"
				title="Add event"
				onclick={add}
			>
				<Icon name="plus" size="1.05em" strokeWidth={2.2} />
				<span class="add-label">Event</span>
			</button>
			<span class="sep" aria-hidden="true"></span>
		{/if}
		<DisplayMenu {settings} />
		{#if authenticationRequired}
			<form method="POST" action="/logout">
				<button type="submit" class="ghost">Sign out</button>
			</form>
		{/if}
	</div>
</header>

<style>
	.topbar {
		display: flex;
		align-items: center;
		gap: 0.75rem;
		height: 3.5rem;
		padding: 0 0.75rem;
		background: var(--surface);
		border-bottom: 1px solid var(--line);
		position: relative;
		z-index: 10;
	}
	.lead {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		min-width: 0;
		flex: 0 1 auto;
	}
	.heading {
		display: grid;
		min-width: 0;
		line-height: 1.15;
	}
	h1 {
		font-family: var(--font-display);
		font-size: 1.125rem;
		font-weight: 600;
		letter-spacing: -0.01em;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.sub {
		font-size: 0.75rem;
		color: var(--muted);
		white-space: nowrap;
		font-variant-numeric: tabular-nums;
	}
	.tools {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		flex: 1 1 auto;
		justify-content: center;
		min-width: 0;
	}
	.trail {
		display: flex;
		align-items: center;
		gap: 0.25rem;
		margin-left: auto;
	}
	.sep {
		width: 1px;
		height: 1.5rem;
		background: var(--line);
		margin: 0 0.35rem;
	}

	/* Search */
	.search {
		position: relative;
		flex: 0 1 19rem;
		min-width: 9rem;
	}
	.search input {
		width: 100%;
		padding-left: 2rem;
		padding-right: 2rem;
		background: var(--surface-2);
		border-color: transparent;
	}
	.search input:hover:not(:focus) {
		border-color: var(--line-strong);
	}
	.search input:focus {
		background: var(--surface);
	}
	.search-icon {
		position: absolute;
		left: 0.65rem;
		top: 50%;
		transform: translateY(-50%);
		color: var(--muted);
		pointer-events: none;
	}
	.slash {
		position: absolute;
		right: 0.6rem;
		top: 50%;
		transform: translateY(-50%);
		pointer-events: none;
	}
	.clear {
		position: absolute;
		right: 0.3rem;
		top: 50%;
		transform: translateY(-50%);
		width: 1.6rem;
		height: 1.6rem;
		padding: 0;
		border: 0;
		box-shadow: none;
		background: transparent;
		color: var(--muted);
	}
	.results {
		position: absolute;
		top: calc(100% + 0.4rem);
		left: 0;
		width: max(100%, 24rem);
		max-height: 22rem;
		overflow-y: auto;
		margin: 0;
		padding: 0.35rem;
		list-style: none;
		background: var(--surface);
		border: 1px solid var(--line);
		border-radius: var(--radius-lg);
		box-shadow: var(--shadow-lg);
		z-index: 30;
	}
	.results-head {
		padding: 0.35rem 0.5rem 0.4rem;
	}
	.results button {
		display: grid;
		grid-template-columns: auto 1fr auto;
		align-items: center;
		gap: 0.6rem;
		width: 100%;
		height: auto;
		padding: 0.5rem;
		border: 0;
		box-shadow: none;
		background: transparent;
		text-align: left;
		font-weight: 500;
	}
	.results button.active {
		background: var(--accent-soft);
	}
	.dot {
		width: 0.6rem;
		height: 0.6rem;
		border-radius: 50%;
	}
	.r-title {
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.r-date {
		font-size: 0.75rem;
		color: var(--muted);
		font-variant-numeric: tabular-nums;
	}
	.none {
		color: var(--muted);
		padding: 0.5rem;
		font-size: 0.8125rem;
		margin: 0;
	}

	/* Chip-style popover triggers */
	.tools :global(.chip-button) {
		gap: 0.4rem;
		padding: 0 0.65rem;
		background: transparent;
		border-color: var(--line-strong);
		box-shadow: none;
		color: var(--ink-2);
	}
	.tools :global(.chip-button:hover) {
		color: var(--ink);
	}
	.tools :global(.chip-button.filtering) {
		background: var(--accent-soft);
		border-color: var(--accent-line);
		color: var(--accent);
	}
	.tools :global(.range-button) {
		max-width: 20rem;
	}
	.range-text {
		overflow: hidden;
		text-overflow: ellipsis;
		font-variant-numeric: tabular-nums;
	}
	.count {
		min-width: 1.15rem;
		height: 1.15rem;
		padding: 0 0.3rem;
		border-radius: 999px;
		background: var(--accent);
		color: var(--accent-ink);
		font-size: 0.6875rem;
		font-weight: 700;
		display: inline-grid;
		place-items: center;
	}
	.tag-menu,
	.range-menu {
		display: grid;
		gap: 0.6rem;
	}
	.menu-head {
		display: flex;
		justify-content: space-between;
		align-items: center;
	}
	.tag-list {
		display: grid;
		gap: 0.1rem;
		max-height: 16rem;
		overflow-y: auto;
		margin: 0 -0.35rem;
	}
	.tag-option {
		display: flex;
		align-items: center;
		gap: 0.6rem;
		padding: 0.4rem 0.35rem;
		border-radius: var(--radius-sm);
		cursor: pointer;
	}
	.tag-option:hover {
		background: var(--surface-hover);
	}
	.range-field {
		display: grid;
		gap: 0.3rem;
		font-size: 0.8125rem;
		color: var(--ink-2);
		font-weight: 500;
	}
	.range-actions {
		display: flex;
		justify-content: space-between;
		gap: 0.5rem;
		margin-top: 0.25rem;
	}

	.add {
		padding: 0 0.85rem 0 0.7rem;
	}

	@media (max-width: 1100px) {
		.range-text {
			display: none;
		}
	}
	@media (max-width: 860px) {
		.add-label,
		.sub {
			display: none;
		}
		.add {
			width: var(--control-h);
			padding: 0;
		}
	}
</style>
