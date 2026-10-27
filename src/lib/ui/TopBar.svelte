<script lang="ts">
	import { formatDate } from '../domain/dateFormat';
	import { toDayNumber, toEndDayNumber, type TimelineDate } from '../domain/dates';
	import { chooseStep, stepPrecision } from '../domain/ticks';
	import type { AppState } from './appState.svelte';
	import DateInput from './DateInput.svelte';

	let { app }: { app: AppState } = $props();

	let from = $state<TimelineDate | null>(null);
	let to = $state<TimelineDate | null>(null);
	let showResults = $state(false);

	// Reset the range inputs whenever another timeline is opened.
	$effect(() => {
		from = app.current?.start ?? null;
		to = app.current?.end ?? null;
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
</script>

<header class="topbar">
	<button
		type="button"
		aria-label="Toggle timelines panel"
		onclick={() => (app.state.leftOpen = !app.state.leftOpen)}>☰</button
	>
	{#if app.current}
		<div class="search">
			<input
				type="search"
				placeholder="Search events…"
				aria-label="Search"
				bind:value={app.state.query}
				onfocus={() => (showResults = true)}
				onkeydown={(e) => e.key === 'Escape' && (showResults = false)}
			/>
			{#if showResults && app.state.query.trim()}
				<ul class="results" role="listbox" aria-label="Search results">
					{#each app.searchMatches as match (match.id)}
						<li role="option" aria-selected={match.id === app.state.selectedId}>
							<button type="button" onclick={() => jump(match.id)}>
								<span>{match.title}</span><small>{formatDate(match.date)}</small>
							</button>
						</li>
					{:else}
						<li class="none">No matching events</li>
					{/each}
				</ul>
			{/if}
		</div>
		<details class="tags">
			<summary>Tags{app.state.tags.length ? ` (${app.state.tags.length})` : ''}</summary>
			<div class="tag-menu">
				{#each app.allTags as tag (tag)}
					<label
						><input
							type="checkbox"
							checked={app.state.tags.includes(tag)}
							onchange={() => toggleTag(tag)}
						/>
						{tag}</label
					>
				{:else}
					<span class="none">No tags yet</span>
				{/each}
				{#if app.state.tags.length}
					<button type="button" onclick={() => (app.state.tags = [])}>Clear</button>
				{/if}
			</div>
		</details>
		<div class="range" aria-label="Visible range">
			{#if from && to}
				<DateInput label="From" value={from} onchange={(d) => ((from = d), zoomToRange())} />
				<span>–</span>
				<DateInput label="To" value={to} onchange={(d) => ((to = d), zoomToRange())} />
			{/if}
			<button type="button" onclick={() => app.fitAll()}>Fit all events</button>
		</div>
		<button type="button" class="add" aria-label="Add event" title="Add event" onclick={add}
			>+</button
		>
	{:else}
		<span class="title">Timeline</span>
	{/if}
</header>

<style>
	.topbar {
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 8px 12px;
		border-bottom: 1px solid #e5e7eb;
		background: #f8fafc;
		flex-wrap: wrap;
	}
	.search {
		position: relative;
	}
	.search input {
		width: 220px;
	}
	.results {
		position: absolute;
		top: 100%;
		left: 0;
		z-index: 10;
		background: white;
		border: 1px solid #d1d5db;
		border-radius: 6px;
		list-style: none;
		margin: 4px 0 0;
		padding: 4px;
		width: 320px;
		max-height: 320px;
		overflow-y: auto;
		box-shadow: 0 4px 12px rgb(0 0 0 / 0.1);
	}
	.results button {
		display: flex;
		justify-content: space-between;
		gap: 8px;
		width: 100%;
		background: none;
		border: 0;
		padding: 6px;
		cursor: pointer;
		text-align: left;
	}
	.results button:hover {
		background: #eff6ff;
	}
	.tags {
		position: relative;
	}
	.tags summary {
		cursor: pointer;
		padding: 4px 8px;
		border: 1px solid #d1d5db;
		border-radius: 6px;
		background: white;
	}
	.tag-menu {
		position: absolute;
		z-index: 10;
		background: white;
		border: 1px solid #d1d5db;
		border-radius: 6px;
		padding: 8px;
		display: grid;
		gap: 4px;
		min-width: 160px;
		max-height: 300px;
		overflow-y: auto;
	}
	.range {
		display: flex;
		align-items: center;
		gap: 6px;
		flex-wrap: wrap;
	}
	.add {
		font-size: 1.2rem;
		width: 32px;
		height: 32px;
		margin-left: auto;
	}
	.none {
		color: #6b7280;
		padding: 6px;
	}
	.title {
		font-weight: 600;
	}
</style>
