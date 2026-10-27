<script lang="ts">
	import { untrack } from 'svelte';
	import type { TimelineDate } from '../domain/dates';
	import type { TimelineInput } from '../domain/schemas';
	import DateInput from './DateInput.svelte';

	type Props = {
		initial: TimelineInput;
		submitLabel: string;
		onsubmit: (input: TimelineInput) => void;
		oncancel?: () => void;
	};
	let { initial, submitLabel, onsubmit, oncancel }: Props = $props();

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
	<label>Name <input name="name" required bind:value={name} /></label>
	<div class="field">
		<span>Start</span><DateInput label="Start" value={start} onchange={(d) => (start = d)} />
	</div>
	<div class="field">
		<span>End</span><DateInput label="End" value={end} onchange={(d) => (end = d)} />
	</div>
	<div class="actions">
		{#if oncancel}<button type="button" onclick={oncancel}>Cancel</button>{/if}
		<button type="submit">{submitLabel}</button>
	</div>
</form>

<style>
	.timeline-form {
		display: grid;
		gap: 6px;
		padding: 8px;
		border: 1px solid #e5e7eb;
		border-radius: 6px;
		background: #f9fafb;
	}
	label,
	.field {
		display: grid;
		gap: 2px;
		font-size: 0.85rem;
	}
	.actions {
		display: flex;
		justify-content: flex-end;
		gap: 6px;
	}
</style>
