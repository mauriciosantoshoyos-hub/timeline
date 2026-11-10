<script lang="ts">
	import { toDayNumber, toEndDayNumber, type TimelineDate } from '../domain/dates';
	import type { TimelineEvent } from '../domain/model';
	import { eventDuration } from '../domain/when';
	import DateInput from './DateInput.svelte';
	import Icon from './Icon.svelte';

	type Dates = Pick<TimelineEvent, 'start' | 'end'>;
	type Props = {
		event: TimelineEvent;
		/** Shown when the event falls outside its Parent Event; saving is still allowed. */
		warning: string | null;
		onchange: (dates: Dates) => void;
	};
	let { event, warning, onchange }: Props = $props();

	const duration = $derived(eventDuration(event));

	/** A start that moves past the end takes the end with it, so the event stays valid. */
	const changeStart = (start: TimelineDate) =>
		onchange({
			start,
			end: toEndDayNumber(event.end) < toDayNumber(start) ? start : event.end
		});
</script>

<div class="field">
	<span class="label">Start</span>
	<DateInput label="Start date" value={event.start} onchange={changeStart} />
</div>
<div class="field">
	<span class="label">End</span>
	<DateInput
		label="End date"
		value={event.end}
		onchange={(end) => onchange({ start: event.start, end })}
	/>
</div>
<p class="duration" data-testid="event-duration">
	<span class="label">Duration</span>
	{duration ?? 'A single moment (start and end are the same)'}
</p>
{#if warning}
	<p class="warning" role="status"><Icon name="alert" size="0.95em" /> {warning}</p>
{/if}

<style>
	.field {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 0.3rem;
	}
	.label {
		font-size: 0.75rem;
		font-weight: 600;
		color: var(--ink-2);
	}
	.duration {
		display: flex;
		align-items: baseline;
		gap: 0.5rem;
		margin: 0;
		font-size: 0.8125rem;
		color: var(--muted);
		font-variant-numeric: tabular-nums;
	}
	.warning {
		display: flex;
		align-items: flex-start;
		gap: 0.35rem;
		margin: 0;
		font-size: 0.8125rem;
		color: var(--warning, #a15c07);
	}
</style>
