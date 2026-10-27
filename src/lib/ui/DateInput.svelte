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
		aria-label="{label} precision"
		value={value.precision}
		onchange={(e) => emit({ precision: (e.currentTarget as HTMLSelectElement).value as Precision })}
	>
		<option value="year">Year</option>
		<option value="month">Month</option>
		<option value="day">Day</option>
	</select>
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
			aria-label="{label} month"
			value={value.month ?? 1}
			onchange={(e) => emit({ month: Number((e.currentTarget as HTMLSelectElement).value) })}
		>
			{#each months as m (m)}
				<option value={m}>{monthName(m)}</option>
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
		aria-label="{label} era"
		value={display.era}
		onchange={(e) => emit({ era: (e.currentTarget as HTMLSelectElement).value as 'BC' | 'AD' })}
	>
		<option value="BC">BC</option>
		<option value="AD">AD</option>
	</select>
</fieldset>

<style>
	.date-input {
		display: flex;
		gap: 4px;
		border: 0;
		padding: 0;
		margin: 0;
		flex-wrap: wrap;
	}
	.year {
		width: 6em;
	}
	.day {
		width: 3.5em;
	}
</style>
