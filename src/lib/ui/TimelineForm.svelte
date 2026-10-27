<script lang="ts">
	import { untrack } from 'svelte';
	import type { TimelineDate } from '../domain/dates';
	import type { TimelineInput } from '../domain/schemas';
	import DateInput from './DateInput.svelte';

	type Props = {
		initial: TimelineInput;
		submitLabel: string;
		heading?: string;
		onsubmit: (input: TimelineInput) => void;
		oncancel?: () => void;
	};
	let { initial, submitLabel, heading, onsubmit, oncancel }: Props = $props();

	// The form edits a copy; later changes to `initial` are deliberately ignored.
	const copy = untrack(() => ({ ...initial }));
	let name = $state(copy.name);
	let start: TimelineDate = $state(copy.start);
	let end: TimelineDate = $state(copy.end);

	const submit = (e: SubmitEvent) => {
		e.preventDefault();
		onsubmit({ name, start, end });
	};
</script>

<form class="timeline-form" onsubmit={submit}>
	{#if heading}<h3>{heading}</h3>{/if}
	<label class="field">
		<span>Name</span>
		<!-- svelte-ignore a11y_autofocus -->
		<input name="name" required placeholder="e.g. The Roman Republic" autofocus bind:value={name} />
	</label>
	<div class="field">
		<span>Starts</span><DateInput label="Start" value={start} onchange={(d) => (start = d)} />
	</div>
	<div class="field">
		<span>Ends</span><DateInput label="End" value={end} onchange={(d) => (end = d)} />
	</div>
	<div class="actions">
		{#if oncancel}<button type="button" class="ghost" onclick={oncancel}>Cancel</button>{/if}
		<button type="submit" class="primary">{submitLabel}</button>
	</div>
</form>

<style>
	.timeline-form {
		display: grid;
		gap: 0.7rem;
		padding: 0.85rem;
		border: 1px solid var(--line);
		border-radius: var(--radius-lg);
		background: var(--surface-2);
		box-shadow: inset 0 1px 0 light-dark(rgb(255 255 255 / 0.6), rgb(255 255 255 / 0.03));
	}
	h3 {
		font-family: var(--font-display);
		font-size: 1rem;
		font-weight: 600;
	}
	.field {
		display: grid;
		gap: 0.3rem;
	}
	.field > span {
		font-size: 0.75rem;
		font-weight: 600;
		color: var(--ink-2);
	}
	.timeline-form :global(input[name='name']) {
		width: 100%;
	}
	.actions {
		display: flex;
		justify-content: flex-end;
		gap: 0.4rem;
		margin-top: 0.15rem;
	}
</style>
