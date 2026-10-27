<script lang="ts">
	import { daysInMonth, type Precision, type TimelineDate } from '../domain/dates';
	import { monthName, toAstronomicalYear, toDisplayYear } from '../domain/dateFormat';

	type Props = { value: TimelineDate; label: string; onchange: (date: TimelineDate) => void };
	let { value, label, onchange }: Props = $props();

	const display = $derived(toDisplayYear(value.year));
	const months = Array.from({ length: 12 }, (_, i) => i + 1);

	const emit = (
		patch: Partial<{
			displayYear: number;
			era: 'BC' | 'AD';
			month: number;
			day: number;
			precision: Precision;
		}>
	) => {
		const displayYear = patch.displayYear ?? display.displayYear;
		const era = patch.era ?? display.era;
		const precision = patch.precision ?? value.precision;
		const year = toAstronomicalYear(displayYear, era);
		const month = patch.month ?? value.month ?? 1;
		const day = Math.min(patch.day ?? value.day ?? 1, daysInMonth(year, month));
		if (precision === 'year') return onchange({ year, precision });
		if (precision === 'month') return onchange({ year, month, precision });
		onchange({ year, month, day, precision });
	};

	const numberFrom = (event: Event): number =>
		Number((event.currentTarget as HTMLInputElement).value);
</script>

<fieldset class="date-input" aria-label={label}>
	<legend class="sr-only">{label}</legend>
	<select
		class="precision"
		aria-label="{label} precision"
		title="Precision"
		value={value.precision}
		onchange={(e) => emit({ precision: (e.currentTarget as HTMLSelectElement).value as Precision })}
	>
		<option value="year">Year</option>
		<option value="month">Month</option>
		<option value="day">Day</option>
	</select>
	<div class="parts">
		{#if value.precision === 'day'}
			<input
				class="day"
				type="number"
				min="1"
				max="31"
				aria-label="{label} day"
				value={value.day ?? 1}
				onchange={(e) => emit({ day: numberFrom(e) })}
			/>
		{/if}
		{#if value.precision !== 'year'}
			<select
				class="month"
				aria-label="{label} month"
				value={value.month ?? 1}
				onchange={(e) => emit({ month: Number((e.currentTarget as HTMLSelectElement).value) })}
			>
				{#each months as m (m)}
					<option value={m}>{monthName(m).slice(0, 3)}</option>
				{/each}
			</select>
		{/if}
		<input
			class="year"
			type="number"
			min="1"
			aria-label="{label} year"
			value={display.displayYear}
			onchange={(e) => emit({ displayYear: numberFrom(e) })}
		/>
		<select
			class="era"
			aria-label="{label} era"
			value={display.era}
			onchange={(e) => emit({ era: (e.currentTarget as HTMLSelectElement).value as 'BC' | 'AD' })}
		>
			<option value="BC">BC</option>
			<option value="AD">AD</option>
		</select>
	</div>
</fieldset>

<style>
	.date-input {
		display: flex;
		gap: 0.35rem;
		flex-wrap: wrap;
		min-width: 0;
	}
	.parts {
		display: flex;
		flex: 1 1 auto;
		min-width: 0;
	}
	.parts > :global(*) {
		border-radius: 0;
		margin-left: -1px;
	}
	.parts > :global(*:first-child) {
		border-radius: var(--radius) 0 0 var(--radius);
		margin-left: 0;
	}
	.parts > :global(*:last-child) {
		border-radius: 0 var(--radius) var(--radius) 0;
	}
	.parts > :global(*:focus) {
		position: relative;
		z-index: 1;
	}
	.precision {
		flex: 0 0 auto;
		width: 5.6rem;
		color: var(--ink-2);
		background-color: var(--surface-2);
	}
	.year {
		flex: 1 1 4.5rem;
		width: 4.5rem;
		min-width: 3.5rem;
	}
	.day {
		flex: 0 0 3.4rem;
		width: 3.4rem;
	}
	.month {
		flex: 0 0 4.7rem;
		width: 4.7rem;
	}
	.era {
		flex: 0 0 4.1rem;
		width: 4.1rem;
		font-weight: 600;
	}
</style>
