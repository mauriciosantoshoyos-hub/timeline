import { civilToDays, daysToCivil, type Precision } from './dates';
import { formatYear, monthName } from './dateFormat';
import { daysVisible, dayToX, type Viewport } from './viewport';

export type TickUnit = 'millennium' | 'century' | 'decade' | 'year' | 'month' | 'day';

/** A tick step: `count` units of `unit`, e.g. 5 decades. */
export type TickStep = { readonly unit: TickUnit; readonly count: number };

export type Tick = { readonly day: number; readonly x: number; readonly label: string };

const DAYS_PER_YEAR = 365.2425;
const DAYS_PER_MONTH = DAYS_PER_YEAR / 12;
const YEARS_PER_UNIT: Record<'millennium' | 'century' | 'decade' | 'year', number> = {
	millennium: 1000,
	century: 100,
	decade: 10,
	year: 1
};

/** Candidate steps from finest to coarsest. */
const STEPS: readonly TickStep[] = [
	{ unit: 'day', count: 1 },
	{ unit: 'day', count: 7 },
	{ unit: 'month', count: 1 },
	{ unit: 'month', count: 3 },
	{ unit: 'year', count: 1 },
	{ unit: 'year', count: 5 },
	{ unit: 'decade', count: 1 },
	{ unit: 'decade', count: 5 },
	{ unit: 'century', count: 1 },
	{ unit: 'century', count: 5 },
	{ unit: 'millennium', count: 1 },
	{ unit: 'millennium', count: 2 },
	{ unit: 'millennium', count: 5 }
];

export const MIN_TICK_SPACING_PX = 80;

export const approxStepDays = (step: TickStep): number => {
	if (step.unit === 'day') return step.count;
	if (step.unit === 'month') return step.count * DAYS_PER_MONTH;
	return step.count * YEARS_PER_UNIT[step.unit] * DAYS_PER_YEAR;
};

/** The finest step whose ticks are at least MIN_TICK_SPACING_PX apart. */
export const chooseStep = (v: Viewport): TickStep => {
	const minDays = (MIN_TICK_SPACING_PX / v.width) * daysVisible(v);
	return STEPS.find((s) => approxStepDays(s) >= minDays) ?? STEPS[STEPS.length - 1];
};

/** The date precision matching a step: used for snapping new events. */
export const stepPrecision = (step: TickStep): Precision =>
	step.unit === 'day' ? 'day' : step.unit === 'month' ? 'month' : 'year';

/**
 * Year ticks fall on round displayed years: 100 BC, 100 AD, 200 AD… BC year N is astronomical
 * year 1 - N, so the BC and AD sides are aligned separately (there is no year 0 to label).
 */
const yearTicks = (startDay: number, endDay: number, stepYears: number): number[] => {
	const firstYear = daysToCivil(Math.floor(startDay)).year;
	const lastYear = daysToCivil(Math.ceil(endDay)).year;
	const years: number[] = [];
	// BC side: astronomical years 1 - k·step for k ≥ 1, ascending.
	const firstBc = Math.max(1, Math.ceil((1 - Math.min(lastYear, 0)) / stepYears));
	for (let k = Math.floor((1 - firstYear) / stepYears); k >= firstBc; k--)
		years.push(1 - k * stepYears);
	// AD side: k·step for k ≥ 1.
	for (
		let y = Math.max(1, Math.ceil(firstYear / stepYears)) * stepYears;
		y <= lastYear;
		y += stepYears
	)
		years.push(y);
	return years.map((year) => civilToDays(year, 1, 1)).filter((day) => day >= startDay);
};

const monthTicks = (startDay: number, endDay: number, stepMonths: number): number[] => {
	const start = daysToCivil(Math.floor(startDay));
	const days: number[] = [];
	let index = Math.ceil((start.year * 12 + start.month - 1) / stepMonths) * stepMonths;
	for (; ; index += stepMonths) {
		const year = Math.floor(index / 12);
		const day = civilToDays(year, index - year * 12 + 1, 1);
		if (day > endDay) return days;
		days.push(day);
	}
};

const dayTicks = (startDay: number, endDay: number, stepDays: number): number[] => {
	const days: number[] = [];
	for (let d = Math.ceil(startDay / stepDays) * stepDays; d <= endDay; d += stepDays) days.push(d);
	return days;
};

const tickDays = (v: Viewport, step: TickStep): number[] => {
	if (step.unit === 'day') return dayTicks(v.startDay, v.endDay, step.count);
	if (step.unit === 'month') return monthTicks(v.startDay, v.endDay, step.count);
	return yearTicks(v.startDay, v.endDay, step.count * YEARS_PER_UNIT[step.unit]);
};

export const tickLabel = (day: number, step: TickStep): string => {
	const c = daysToCivil(day);
	if (step.unit === 'day') return `${c.day} ${monthName(c.month)} ${formatYear(c.year)}`;
	if (step.unit === 'month') return `${monthName(c.month)} ${formatYear(c.year)}`;
	return formatYear(c.year);
};

export const ticks = (v: Viewport): Tick[] => {
	const step = chooseStep(v);
	return tickDays(v, step)
		.filter((day) => day >= v.startDay && day <= v.endDay)
		.map((day) => ({ day, x: dayToX(v, day), label: tickLabel(day, step) }));
};
