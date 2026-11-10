import { err, ok, type Result } from './result';

export type Precision = 'year' | 'month' | 'day';

/** A calendar date in the proleptic Gregorian calendar with astronomical year numbering. */
export type TimelineDate = {
	readonly year: number;
	readonly month?: number;
	readonly day?: number;
	readonly precision: Precision;
};

type DurationUnit = 'days' | 'months' | 'years';
/** How events stored their length before they had end dates; used only to upgrade old data. */
export type Duration = { readonly amount: number; readonly unit: DurationUnit };

export const MIN_YEAR = -19999;
export const MAX_YEAR = 3000;
const MONTHS_PER_YEAR = 12;
const DAYS_PER_ERA = 146097;
const YEARS_PER_ERA = 400;

export const isLeapYear = (year: number): boolean =>
	(year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;

export const daysInMonth = (year: number, month: number): number => {
	if (month === 2) return isLeapYear(year) ? 29 : 28;
	return [4, 6, 9, 11].includes(month) ? 30 : 31;
};

/** Days since 1970-01-01 (Howard Hinnant's days_from_civil; works for negative years). */
export const civilToDays = (year: number, month: number, day: number): number => {
	const y = month <= 2 ? year - 1 : year;
	const era = Math.floor(y / YEARS_PER_ERA);
	const yearOfEra = y - era * YEARS_PER_ERA;
	const shiftedMonth = month > 2 ? month - 3 : month + 9;
	const dayOfYear = Math.floor((153 * shiftedMonth + 2) / 5) + day - 1;
	const dayOfEra =
		yearOfEra * 365 + Math.floor(yearOfEra / 4) - Math.floor(yearOfEra / 100) + dayOfYear;
	return era * DAYS_PER_ERA + dayOfEra - 719468;
};

export type CivilDate = { year: number; month: number; day: number };

export const daysToCivil = (days: number): CivilDate => {
	const z = days + 719468;
	const era = Math.floor(z / DAYS_PER_ERA);
	const dayOfEra = z - era * DAYS_PER_ERA;
	const yearOfEra = Math.floor(
		(dayOfEra -
			Math.floor(dayOfEra / 1460) +
			Math.floor(dayOfEra / 36524) -
			Math.floor(dayOfEra / 146096)) /
			365
	);
	const dayOfYear =
		dayOfEra - (365 * yearOfEra + Math.floor(yearOfEra / 4) - Math.floor(yearOfEra / 100));
	const mp = Math.floor((5 * dayOfYear + 2) / 153);
	const day = dayOfYear - Math.floor((153 * mp + 2) / 5) + 1;
	const month = mp < 10 ? mp + 3 : mp - 9;
	const year = yearOfEra + era * YEARS_PER_ERA + (month <= 2 ? 1 : 0);
	return { year, month, day };
};

/** The first calendar day covered by a date, e.g. 1 January for a year-only date. */
export const periodStart = (date: TimelineDate): CivilDate => ({
	year: date.year,
	month: date.precision === 'year' ? 1 : (date.month ?? 1),
	day: date.precision === 'day' ? (date.day ?? 1) : 1
});

/** The last calendar day covered by a date, e.g. 31 December for a year-only date. */
export const periodEnd = (date: TimelineDate): CivilDate => {
	if (date.precision === 'year') return { year: date.year, month: 12, day: 31 };
	const month = date.month ?? 1;
	if (date.precision === 'month')
		return { year: date.year, month, day: daysInMonth(date.year, month) };
	return { year: date.year, month, day: date.day ?? 1 };
};

const civilDays = (c: CivilDate): number => civilToDays(c.year, c.month, c.day);

export const toDayNumber = (date: TimelineDate): number => civilDays(periodStart(date));
export const toEndDayNumber = (date: TimelineDate): number => civilDays(periodEnd(date));

export const MIN_DAY = civilToDays(MIN_YEAR, 1, 1);
export const MAX_DAY = civilToDays(MAX_YEAR, 12, 31);

const isInteger = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n);

const validateMonthDay = (date: TimelineDate): Result<TimelineDate> => {
	if (date.precision === 'year') return ok({ year: date.year, precision: 'year' });
	if (!isInteger(date.month) || date.month < 1 || date.month > MONTHS_PER_YEAR)
		return err('Month must be a whole number from 1 to 12.');
	if (date.precision === 'month')
		return ok({ year: date.year, month: date.month, precision: 'month' });
	const maxDay = daysInMonth(date.year, date.month);
	if (!isInteger(date.day) || date.day < 1 || date.day > maxDay)
		return err(`Day must be a whole number from 1 to ${maxDay} for that month.`);
	return ok({ year: date.year, month: date.month, day: date.day, precision: 'day' });
};

/** Validates a date and normalises it so it only carries the fields its precision needs. */
export const validateDate = (date: TimelineDate): Result<TimelineDate> => {
	if (!isInteger(date.year)) return err('Year must be a whole number.');
	if (date.year < MIN_YEAR || date.year > MAX_YEAR)
		return err('Year must be between 20,000 BC and 3000 AD.');
	return validateMonthDay(date);
};

const addMonthsToCivil = (c: CivilDate, months: number): CivilDate => {
	const index = c.year * MONTHS_PER_YEAR + (c.month - 1) + months;
	const year = Math.floor(index / MONTHS_PER_YEAR);
	const month = index - year * MONTHS_PER_YEAR + 1;
	return { year, month, day: Math.min(c.day, daysInMonth(year, month)) };
};

/** Day number reached by adding a duration to the start of a date's period. */
export const addDuration = (date: TimelineDate, duration: Duration): number => {
	const start = periodStart(date);
	if (duration.unit === 'days') return civilDays(start) + duration.amount;
	const months = duration.unit === 'months' ? duration.amount : duration.amount * MONTHS_PER_YEAR;
	return civilDays(addMonthsToCivil(start, months));
};

/** Builds a date of the given precision from a day number. */
export const fromDayNumber = (days: number, precision: Precision): TimelineDate => {
	const c = daysToCivil(days);
	if (precision === 'year') return { year: c.year, precision };
	if (precision === 'month') return { year: c.year, month: c.month, precision };
	return { ...c, precision };
};

/** Whole calendar years, months, and days. */
export type Elapsed = { readonly years: number; readonly months: number; readonly days: number };

/**
 * Time from the start of `startDay` to the start of `endDayExclusive`, counted the way a
 * calendar does: whole months first (clamped to the month's length), then the remaining days.
 */
export const elapsedBetween = (startDay: number, endDayExclusive: number): Elapsed => {
	const from = daysToCivil(startDay);
	const to = daysToCivil(endDayExclusive);
	const monthSteps = (to.year - from.year) * MONTHS_PER_YEAR + (to.month - from.month);
	const months = to.day < from.day ? monthSteps - 1 : monthSteps;
	const days = endDayExclusive - civilDays(addMonthsToCivil(from, months));
	return {
		years: Math.floor(months / MONTHS_PER_YEAR),
		months: months % MONTHS_PER_YEAR,
		days
	};
};

/** True when both dates name the same period with the same precision. */
export const isSameDate = (a: TimelineDate, b: TimelineDate): boolean =>
	a.precision === b.precision && toDayNumber(a) === toDayNumber(b);

export const compareDates = (a: TimelineDate, b: TimelineDate): number =>
	toDayNumber(a) - toDayNumber(b);
