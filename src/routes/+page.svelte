<script lang="ts">
	import { onMount } from 'svelte';
	import { makeApi } from '#lib/ui/api.ts';
	import { createAppState } from '#lib/ui/appState.svelte.ts';
	import EventPanel from '#lib/ui/EventPanel.svelte';
	import LeftPanel from '#lib/ui/LeftPanel.svelte';
	import TimelineView from '#lib/ui/TimelineView.svelte';
	import TopBar from '#lib/ui/TopBar.svelte';

	const app = createAppState(makeApi((...args) => fetch(...args)));
	const newId = () => crypto.randomUUID();

	onMount(async () => {
		await app.loadTimelines();
		const first = app.state.timelines[0];
		if (first) await app.selectTimeline(first.id);
	});

	const onkeydown = (e: KeyboardEvent) => {
		if (e.key === 'Escape' && app.state.selectedId) app.state.selectedId = null;
	};
</script>

<svelte:head
	><title>{app.current ? `${app.current.name} · Timeline` : 'Timeline'}</title></svelte:head
>
<svelte:window {onkeydown} />

<div class="app" class:left-open={app.state.leftOpen} class:right-open={app.selected !== null}>
	<div class="top"><TopBar {app} /></div>
	{#if app.state.leftOpen}
		<div class="leftcol"><LeftPanel {app} /></div>
	{/if}
	<main class="center">
		{#if app.current}
			<TimelineView {app} />
		{:else}
			<p class="welcome">Create or select a timeline to begin.</p>
		{/if}
	</main>
	{#if app.selected}
		<div class="rightcol"><EventPanel {app} event={app.selected} {newId} /></div>
	{/if}
	{#if app.state.error}
		<div class="toast error" role="alert">
			{app.state.error}
			<button type="button" aria-label="Dismiss" onclick={() => (app.state.error = null)}>✕</button>
		</div>
	{:else if app.state.notice}
		<div class="toast" role="status">
			{app.state.notice}
			<button type="button" aria-label="Dismiss" onclick={() => (app.state.notice = null)}>✕</button
			>
		</div>
	{/if}
</div>

<style>
	:global(body) {
		margin: 0;
		font-family: system-ui, sans-serif;
		color: #111827;
	}
	:global(button) {
		font: inherit;
		cursor: pointer;
	}
	:global(button.danger) {
		color: #b91c1c;
	}
	.app {
		display: grid;
		grid-template-rows: auto 1fr;
		grid-template-columns: 0 1fr 0;
		grid-template-areas: 'top top top' 'left center right';
		height: 100vh;
	}
	.app.left-open {
		grid-template-columns: 280px 1fr 0;
	}
	.app.right-open {
		grid-template-columns: 0 1fr 360px;
	}
	.app.left-open.right-open {
		grid-template-columns: 280px 1fr 360px;
	}
	.top {
		grid-area: top;
	}
	.leftcol {
		grid-area: left;
		border-right: 1px solid #e5e7eb;
		min-height: 0;
	}
	.center {
		grid-area: center;
		min-width: 0;
		min-height: 0;
	}
	.rightcol {
		grid-area: right;
		border-left: 1px solid #e5e7eb;
		min-height: 0;
	}
	.welcome {
		text-align: center;
		color: #6b7280;
		margin-top: 20vh;
	}
	.toast {
		position: fixed;
		bottom: 16px;
		left: 50%;
		transform: translateX(-50%);
		background: #1f2937;
		color: white;
		padding: 8px 12px;
		border-radius: 6px;
		display: flex;
		gap: 12px;
		align-items: center;
		z-index: 20;
	}
	.toast.error {
		background: #b91c1c;
	}
	.toast button {
		background: none;
		border: 0;
		color: inherit;
	}
</style>
