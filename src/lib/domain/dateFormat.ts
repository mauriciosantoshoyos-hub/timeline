import type { Elapsed, TimelineDate } from './dates';

const MONTH_NAMES = [
	'Jan',
	'Feb',
	'Mar',
	'Apr',
	'May',
	'Jun',
	'Jul',
	'Aug',
	'Sep',
	'Oct',
	'Nov',
	'Dec'
];

export const formatYear = (year: number): string => (year > 0 ? `${year} AD` : `${1 - year} BC`);

export const formatDate = (date: TimelineDate): string => {
	const year = formatYear(date.year);
	if (date.precision === 'year') return year;
	const month = MONTH_NAMES[(date.month ?? 1) - 1];
	if (date.precision === 'month') return `${month} ${year}`;
	return `${date.day} ${month} ${year}`;
};

export const monthName = (month: number): string => MONTH_NAMES[month - 1];

const plural = (amount: number, unit: string): string =>
	`${amount} ${unit}${amount === 1 ? '' : 's'}`;

/** "2 years, 3 months, 5 days", leaving out zero parts. */
export const formatElapsed = (elapsed: Elapsed): string => {
	const parts = [
		[elapsed.years, 'year'],
		[elapsed.months, 'month'],
		[elapsed.days, 'day']
	] as const;
	const shown = parts.filter(([amount]) => amount > 0).map(([n, unit]) => plural(n, unit));
	return shown.length ? shown.join(', ') : '0 days';
};

/** Converts a BC/AD display year into an astronomical year. */
export const toAstronomicalYear = (displayYear: number, era: 'BC' | 'AD'): number =>
	era === 'AD' ? displayYear : 1 - displayYear;

export const toDisplayYear = (year: number): { displayYear: number; era: 'BC' | 'AD' } =>
	year > 0 ? { displayYear: year, era: 'AD' } : { displayYear: 1 - year, era: 'BC' };

const pad = (n: number): string => String(n).padStart(2, '0');

/** Formats epoch milliseconds as `YYYY-MM-DD HH:mm` in UTC. Uses Date only for wall-clock time. */
export const formatTimestamp = (ms: number): string => {
	const d = new Date(ms);
	return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
};
