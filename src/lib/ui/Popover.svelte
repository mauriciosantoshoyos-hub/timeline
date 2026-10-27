<script lang="ts">
	import type { Snippet } from 'svelte';

	type Props = {
		label: string;
		trigger: Snippet;
		content: Snippet<[() => void]>;
		align?: 'start' | 'end';
		triggerClass?: string;
		title?: string;
		width?: string;
	};
	let {
		label,
		trigger,
		content,
		align = 'start',
		triggerClass = '',
		title,
		width = '18rem'
	}: Props = $props();

	let open = $state(false);
	let root: HTMLDivElement | undefined = $state();

	const close = () => (open = false);

	$effect(() => {
		if (!open) return;
		const onDown = (e: PointerEvent) => {
			if (root && !root.contains(e.target as Node)) close();
		};
		const onKey = (e: KeyboardEvent) => {
			if (e.key === 'Escape') close();
		};
		document.addEventListener('pointerdown', onDown, true);
		document.addEventListener('keydown', onKey);
		return () => {
			document.removeEventListener('pointerdown', onDown, true);
			document.removeEventListener('keydown', onKey);
		};
	});
</script>

<div class="popover" bind:this={root}>
	<button
		type="button"
		class={triggerClass}
		class:active={open}
		aria-haspopup="dialog"
		aria-expanded={open}
		aria-label={label}
		{title}
		onclick={() => (open = !open)}
	>
		{@render trigger()}
	</button>
	{#if open}
		<div class="panel {align}" role="dialog" aria-label={label} style:width>
			{@render content(close)}
		</div>
	{/if}
</div>

<style>
	.popover {
		position: relative;
	}
	.panel {
		position: absolute;
		top: calc(100% + 0.4rem);
		z-index: 30;
		max-width: calc(100vw - 1.5rem);
		background: var(--surface);
		border: 1px solid var(--line);
		border-radius: var(--radius-lg);
		box-shadow: var(--shadow-lg);
		padding: 0.75rem;
		animation: pop 140ms var(--ease);
		transform-origin: top;
	}
	.panel.start {
		left: 0;
	}
	.panel.end {
		right: 0;
	}
	.active {
		background: var(--surface-hover) !important;
		color: var(--ink) !important;
	}
	@keyframes pop {
		from {
			opacity: 0;
			transform: translateY(-4px) scale(0.98);
		}
	}
</style>
