<script lang="ts">
	import type { Snippet } from 'svelte';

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

<dialog bind:this={dialog} aria-label={title} oncancel={(e) => (e.preventDefault(), oncancel())}>
	<h2>{title}</h2>
	{@render children?.()}
	<div class="actions">
		<button type="button" onclick={oncancel}>Cancel</button>
		<button type="button" class="danger" onclick={onconfirm}>{confirmLabel}</button>
	</div>
</dialog>

<style>
	dialog {
		border: 1px solid #d1d5db;
		border-radius: 8px;
		padding: 16px 20px;
		max-width: 420px;
	}
	h2 {
		margin: 0 0 8px;
		font-size: 1.1rem;
	}
	.actions {
		display: flex;
		justify-content: flex-end;
		gap: 8px;
		margin-top: 16px;
	}
</style>
