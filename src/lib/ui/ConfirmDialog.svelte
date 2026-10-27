<script lang="ts">
	import type { Snippet } from 'svelte';
	import Icon from './Icon.svelte';

	type Props = {
		open: boolean;
		title: string;
		confirmLabel?: string;
		onconfirm: () => void;
		oncancel: () => void;
		children?: Snippet;
	};
	let { open, title, confirmLabel = 'Delete', onconfirm, oncancel, children }: Props = $props();

	let dialog: HTMLDialogElement | undefined = $state();

	$effect(() => {
		if (!dialog) return;
		if (open && !dialog.open) dialog.showModal();
		if (!open && dialog.open) dialog.close();
	});
</script>

<dialog
	bind:this={dialog}
	aria-label={title}
	oncancel={(e) => (e.preventDefault(), oncancel())}
	onclick={(e) => e.target === dialog && oncancel()}
>
	<div class="body">
		<div class="badge"><Icon name="alert" size="1.25rem" /></div>
		<div class="content">
			<h2>{title}</h2>
			{@render children?.()}
		</div>
	</div>
	<div class="actions">
		<button type="button" class="ghost" onclick={oncancel}>Cancel</button>
		<button type="button" class="danger solid" onclick={onconfirm}>{confirmLabel}</button>
	</div>
</dialog>

<style>
	dialog {
		width: min(28rem, calc(100vw - 2rem));
		padding: 0;
		border: 1px solid var(--line);
		border-radius: var(--radius-lg);
		background: var(--surface);
		color: var(--ink);
		box-shadow: var(--shadow-lg);
	}
	dialog[open] {
		animation: dialog-in 180ms var(--ease);
	}
	dialog::backdrop {
		background: var(--overlay);
		backdrop-filter: blur(2px);
	}
	.body {
		display: flex;
		gap: 0.9rem;
		padding: 1.25rem 1.25rem 0.75rem;
	}
	.badge {
		flex: none;
		width: 2.4rem;
		height: 2.4rem;
		border-radius: 50%;
		display: grid;
		place-items: center;
		color: var(--danger);
		background: var(--danger-soft);
	}
	.content {
		min-width: 0;
		color: var(--ink-2);
		line-height: 1.5;
	}
	.content :global(p) {
		margin: 0.35rem 0 0;
	}
	h2 {
		font-family: var(--font-display);
		font-size: 1.15rem;
		font-weight: 600;
		color: var(--ink);
		line-height: 1.3;
		overflow-wrap: anywhere;
	}
	.actions {
		display: flex;
		justify-content: flex-end;
		gap: 0.5rem;
		padding: 0.75rem 1.25rem 1.1rem;
	}
	@keyframes dialog-in {
		from {
			opacity: 0;
			transform: translateY(6px) scale(0.98);
		}
	}
</style>
