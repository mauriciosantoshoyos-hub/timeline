<script lang="ts">
	import { onMount } from 'svelte';
	import { makeApi } from '#lib/ui/api.ts';
	import { createAppState } from '#lib/ui/appState.svelte.ts';
	import EventPanel from '#lib/ui/EventPanel.svelte';
	import Icon from '#lib/ui/Icon.svelte';
	import LeftPanel from '#lib/ui/LeftPanel.svelte';
	import { createSettings } from '#lib/ui/settings.svelte.ts';
	import TimelineView from '#lib/ui/TimelineView.svelte';
	import TopBar from '#lib/ui/TopBar.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const app = createAppState(makeApi((...args) => fetch(...args)));
	const settings = createSettings();
	const newId = () => crypto.randomUUID();
	let loaded = $state(false);

	onMount(async () => {
		await app.loadTimelines();
		const first = app.state.timelines[0];
		if (first) await app.selectTimeline(first.id);
		loaded = true;
	});

	// Notices fade on their own; errors stay until dismissed.
	$effect(() => {
		if (!app.state.notice) return;
		const timer = setTimeout(() => (app.state.notice = null), 4000);
		return () => clearTimeout(timer);
	});

	const onkeydown = (e: KeyboardEvent) => {
		if (e.key !== 'Escape' || !app.state.selectedId) return;
		if ((e.target as HTMLElement).closest('dialog, [role="dialog"]')) return;
		app.state.selectedId = null;
	};

	const startCreating = () => {
		app.state.leftOpen = true;
		app.state.creatingTimeline = true;
	};
</script>

<svelte:head
	><title>{app.current ? `${app.current.name} · Timeline` : 'Timeline'}</title></svelte:head
>
<svelte:window {onkeydown} />

<div class="app" class:left-open={app.state.leftOpen} class:right-open={app.selected !== null}>
	<div class="top">
		<TopBar {app} {settings} authenticationRequired={data.authentication.required} />
	</div>
	{#if app.state.leftOpen}
		<div class="leftcol"><LeftPanel {app} /></div>
	{/if}
	<main class="center">
		{#if app.current}
			<TimelineView {app} scale={settings.scale} />
		{:else if loaded}
			<div class="welcome">
				<div class="welcome-card">
					<svg class="welcome-art" viewBox="0 0 240 80" aria-hidden="true">
						<line x1="8" y1="28" x2="232" y2="28" class="w-axis" />
						{#each [28, 76, 124, 172, 220] as x (x)}
							<line x1={x} y1="22" x2={x} y2="34" class="w-tick" />
						{/each}
						<line x1="52" y1="28" x2="52" y2="50" class="w-stem" />
						<circle cx="52" cy="50" r="6" class="w-a" />
						<rect x="104" y="58" width="78" height="12" rx="6" class="w-b" />
						<line x1="104" y1="28" x2="104" y2="58" class="w-stem" />
						<path d="M200 38 l7 7 -7 7 -7 -7z" class="w-c" />
					</svg>
					{#if app.state.timelines.length === 0}
						<h2>Begin your first timeline</h2>
						<p>
							Lay out events from 20,000 BC to 3000 AD: points, spans, notes, images and links
							between events, all stored on this machine.
						</p>
						<button type="button" class="primary" onclick={startCreating}>
							<Icon name="plus" strokeWidth={2.2} /> New timeline
						</button>
					{:else}
						<h2>Choose a timeline</h2>
						<p>Pick one from the sidebar, or start a new one.</p>
						<div class="welcome-actions">
							{#if !app.state.leftOpen}
								<button type="button" onclick={() => (app.state.leftOpen = true)}>
									<Icon name="sidebar" /> Show timelines
								</button>
							{/if}
							<button type="button" class="primary" onclick={startCreating}>
								<Icon name="plus" strokeWidth={2.2} /> New timeline
							</button>
						</div>
					{/if}
				</div>
			</div>
		{/if}
	</main>
	{#if app.selected}
		<div class="rightcol"><EventPanel {app} event={app.selected} {newId} /></div>
	{/if}
	{#if app.state.error}
		<div class="toast error" role="alert">
			<Icon name="alert" size="1.1em" />
			<span>{app.state.error}</span>
			<button type="button" aria-label="Dismiss" onclick={() => (app.state.error = null)}>
				<Icon name="x" size="0.95em" />
			</button>
		</div>
	{:else if app.state.notice}
		<div class="toast" role="status">
			<Icon name="check" size="1.1em" />
			<span>{app.state.notice}</span>
			<button type="button" aria-label="Dismiss" onclick={() => (app.state.notice = null)}>
				<Icon name="x" size="0.95em" />
			</button>
		</div>
	{/if}
</div>

<style>
	.app {
		--left-w: min(17.5rem, 24vw);
		--right-w: min(24rem, 32vw);
		display: grid;
		grid-template-rows: auto minmax(0, 1fr);
		grid-template-columns: 0 minmax(0, 1fr) 0;
		grid-template-areas: 'top top top' 'left center right';
		height: 100vh;
		height: 100dvh;
		overflow: hidden;
	}
	.app.left-open {
		grid-template-columns: var(--left-w) minmax(0, 1fr) 0;
	}
	.app.right-open {
		grid-template-columns: 0 minmax(0, 1fr) var(--right-w);
	}
	.app.left-open.right-open {
		grid-template-columns: var(--left-w) minmax(0, 1fr) var(--right-w);
	}
	.top {
		grid-area: top;
	}
	.leftcol {
		grid-area: left;
		min-height: 0;
		background: var(--surface);
		border-right: 1px solid var(--line);
	}
	.center {
		grid-area: center;
		min-width: 0;
		min-height: 0;
		background: var(--canvas);
		position: relative;
	}
	.rightcol {
		grid-area: right;
		min-height: 0;
		background: var(--surface);
		border-left: 1px solid var(--line);
		box-shadow: -12px 0 32px -24px light-dark(rgb(40 30 20 / 0.35), rgb(0 0 0 / 0.8));
		animation: slide-in 180ms var(--ease);
	}
	@keyframes slide-in {
		from {
			opacity: 0;
			transform: translateX(12px);
		}
	}

	.welcome {
		height: 100%;
		display: grid;
		place-items: center;
		padding: 2rem;
		background:
			radial-gradient(
				ellipse 60% 50% at 50% 40%,
				color-mix(in srgb, var(--accent) 7%, transparent),
				transparent
			),
			var(--canvas);
	}
	.welcome-card {
		max-width: 27rem;
		text-align: center;
		display: grid;
		justify-items: center;
		gap: 0.85rem;
	}
	.welcome-art {
		width: 15rem;
		margin-bottom: 0.5rem;
	}
	.w-axis {
		stroke: var(--line-strong);
		stroke-width: 2;
		stroke-linecap: round;
	}
	.w-tick {
		stroke: var(--line-strong);
		stroke-width: 1.5;
	}
	.w-stem {
		stroke: var(--faint);
		stroke-dasharray: 2 3;
	}
	.w-a {
		fill: var(--accent);
	}
	.w-b {
		fill: color-mix(in srgb, #3b6fb6 25%, transparent);
		stroke: #3b6fb6;
		stroke-width: 1.5;
	}
	.w-c {
		fill: #d48a1f;
	}
	.welcome h2 {
		font-family: var(--font-display);
		font-size: 1.75rem;
		font-weight: 600;
		letter-spacing: -0.015em;
		line-height: 1.15;
	}
	.welcome p {
		margin: 0 0 0.5rem;
		color: var(--muted);
		font-size: 0.9375rem;
		line-height: 1.55;
		text-wrap: pretty;
	}
	.welcome-actions {
		display: flex;
		gap: 0.5rem;
	}

	.toast {
		position: fixed;
		bottom: 1.25rem;
		left: 50%;
		transform: translateX(-50%);
		display: flex;
		align-items: center;
		gap: 0.6rem;
		max-width: min(36rem, calc(100vw - 2rem));
		padding: 0.55rem 0.5rem 0.55rem 0.85rem;
		border-radius: var(--radius-lg);
		background: light-dark(#26231d, #ece7dc);
		color: light-dark(#f4f1ea, #1b1914);
		box-shadow: var(--shadow-lg);
		font-weight: 500;
		z-index: 50;
		animation: rise 200ms var(--ease);
	}
	.toast :global(.icon) {
		color: var(--success);
	}
	.toast.error {
		background: var(--danger);
		color: light-dark(#fff, #1b0d0b);
	}
	.toast.error :global(.icon) {
		color: inherit;
	}
	.toast button {
		height: 1.75rem;
		width: 1.75rem;
		padding: 0;
		border: 0;
		background: transparent;
		color: inherit;
		box-shadow: none;
		opacity: 0.75;
	}
	.toast button:hover:not(:disabled) {
		background: rgb(127 127 127 / 0.2);
		opacity: 1;
	}
	.toast button :global(.icon) {
		color: inherit;
	}
	@keyframes rise {
		from {
			opacity: 0;
			transform: translate(-50%, 8px);
		}
	}

	@media (max-width: 1000px) {
		.app {
			--left-w: min(15rem, 30vw);
			--right-w: min(21rem, 40vw);
		}
	}
</style>
