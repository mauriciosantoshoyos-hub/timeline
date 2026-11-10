import { describe, expect, it } from 'vitest';
import {
	addDuration,
	civilToDays,
	compareDates,
	daysInMonth,
	daysToCivil,
	fromDayNumber,
	isLeapYear,
	MAX_DAY,
	MIN_DAY,
	elapsedBetween,
	isSameDate,
	periodEnd,
	toDayNumber,
	toEndDayNumber,
	validateDate
} from '../../src/lib/domain/dates';

describe('day numbers', () => {
	it('uses 1970-01-01 as day 0', () => {
		expect(civilToDays(1970, 1, 1)).toBe(0);
		expect(daysToCivil(0)).toEqual({ year: 1970, month: 1, day: 1 });
	});

	it('round-trips every day across the 1 BC ↔ 1 AD boundary', () => {
		const start = civilToDays(-1, 12, 1);
		for (let d = start; d < start + 800; d++) expect(civilToDays(...civil(d))).toBe(d);
	});

	it('puts 31 Dec 1 BC (year 0) the day before 1 Jan 1 AD', () => {
		expect(civilToDays(1, 1, 1) - civilToDays(0, 12, 31)).toBe(1);
	});

	it('round-trips the range limits', () => {
		expect(daysToCivil(MIN_DAY)).toEqual({ year: -19999, month: 1, day: 1 });
		expect(daysToCivil(MAX_DAY)).toEqual({ year: 3000, month: 12, day: 31 });
	});

	it('counts 366 days in a leap year and 365 otherwise', () => {
		expect(civilToDays(2001, 1, 1) - civilToDays(2000, 1, 1)).toBe(366);
		expect(civilToDays(1901, 1, 1) - civilToDays(1900, 1, 1)).toBe(365);
		expect(civilToDays(1, 1, 1) - civilToDays(0, 1, 1)).toBe(366);
	});
});

const civil = (d: number): [number, number, number] => {
	const c = daysToCivil(d);
	return [c.year, c.month, c.day];
};

describe('leap years', () => {
	it('follows the proleptic Gregorian rules, including year 0 and negative years', () => {
		expect([2000, 2024, 0, -4, -400].map(isLeapYear)).toEqual([true, true, true, true, true]);
		expect([1900, 2023, -1, -100].map(isLeapYear)).toEqual([false, false, false, false]);
	});

	it('gives February 29 days in leap years', () => {
		expect(daysInMonth(2024, 2)).toBe(29);
		expect(daysInMonth(2023, 2)).toBe(28);
		expect(daysInMonth(2023, 4)).toBe(30);
		expect(daysInMonth(2023, 12)).toBe(31);
	});
});

describe('validateDate', () => {
	it('accepts the range limits', () => {
		expect(validateDate({ year: -19999, precision: 'year' }).ok).toBe(true);
		expect(validateDate({ year: 3000, month: 12, day: 31, precision: 'day' }).ok).toBe(true);
	});

	it('rejects dates before 20000 BC and after 3000 AD', () => {
		expect(validateDate({ year: -20000, precision: 'year' })).toEqual({
			ok: false,
			error: 'Year must be between 20,000 BC and 3000 AD.'
		});
		expect(validateDate({ year: 3001, precision: 'year' }).ok).toBe(false);
	});

	it('rejects non-integer years, months, and days', () => {
		expect(validateDate({ year: 1.5, precision: 'year' }).ok).toBe(false);
		expect(validateDate({ year: 1, month: 13, precision: 'month' }).ok).toBe(false);
		expect(validateDate({ year: 1, precision: 'month' }).ok).toBe(false);
		expect(validateDate({ year: 1, month: 1, precision: 'day' }).ok).toBe(false);
	});

	it('rejects 29 February outside leap years', () => {
		expect(validateDate({ year: 2023, month: 2, day: 29, precision: 'day' }).ok).toBe(false);
		expect(validateDate({ year: 2024, month: 2, day: 29, precision: 'day' }).ok).toBe(true);
	});

	it('drops fields finer than the precision', () => {
		expect(validateDate({ year: 5, month: 3, day: 9, precision: 'year' })).toEqual({
			ok: true,
			value: { year: 5, precision: 'year' }
		});
		expect(validateDate({ year: 5, month: 3, day: 9, precision: 'month' })).toEqual({
			ok: true,
			value: { year: 5, month: 3, precision: 'month' }
		});
	});
});

describe('periods', () => {
	it('places year-only and month-only dates at the start of their period', () => {
		expect(toDayNumber({ year: 2000, precision: 'year' })).toBe(civilToDays(2000, 1, 1));
		expect(toDayNumber({ year: 2000, month: 5, precision: 'month' })).toBe(civilToDays(2000, 5, 1));
	});

	it('ends year-only and month-only periods on their last day', () => {
		expect(toEndDayNumber({ year: 2000, precision: 'year' })).toBe(civilToDays(2000, 12, 31));
		expect(periodEnd({ year: 2024, month: 2, precision: 'month' })).toEqual({
			year: 2024,
			month: 2,
			day: 29
		});
		expect(toEndDayNumber({ year: 2000, month: 5, day: 3, precision: 'day' })).toBe(
			civilToDays(2000, 5, 3)
		);
	});

	it('defaults missing month and day fields to 1', () => {
		expect(toDayNumber({ year: 2000, precision: 'month' })).toBe(civilToDays(2000, 1, 1));
		expect(toDayNumber({ year: 2000, precision: 'day' })).toBe(civilToDays(2000, 1, 1));
		expect(toEndDayNumber({ year: 2000, precision: 'month' })).toBe(civilToDays(2000, 1, 31));
		expect(toEndDayNumber({ year: 2000, precision: 'day' })).toBe(civilToDays(2000, 1, 1));
	});

	it('compares dates by their start day', () => {
		expect(
			compareDates({ year: -5, precision: 'year' }, { year: 1, precision: 'year' })
		).toBeLessThan(0);
	});
});

describe('addDuration', () => {
	const jan31 = { year: 2023, month: 1, day: 31, precision: 'day' } as const;

	it('adds days', () => {
		expect(addDuration(jan31, { amount: 1, unit: 'days' })).toBe(civilToDays(2023, 2, 1));
	});

	it('clamps to the end of the month when adding months', () => {
		expect(addDuration(jan31, { amount: 1, unit: 'months' })).toBe(civilToDays(2023, 2, 28));
		expect(addDuration({ ...jan31, year: 2024 }, { amount: 1, unit: 'months' })).toBe(
			civilToDays(2024, 2, 29)
		);
	});

	it('adds years from 29 February to 28 February', () => {
		const leap = { year: 2024, month: 2, day: 29, precision: 'day' } as const;
		expect(addDuration(leap, { amount: 1, unit: 'years' })).toBe(civilToDays(2025, 2, 28));
	});

	it('crosses from BC into AD', () => {
		expect(addDuration({ year: -1, precision: 'year' }, { amount: 2, unit: 'years' })).toBe(
			civilToDays(1, 1, 1)
		);
	});

	it('starts year-only durations on 1 January', () => {
		expect(addDuration({ year: 10, precision: 'year' }, { amount: 3, unit: 'months' })).toBe(
			civilToDays(10, 4, 1)
		);
	});
});

describe('elapsed time and building dates', () => {
	const between = (from: [number, number, number], to: [number, number, number]) =>
		elapsedBetween(civilToDays(...from), civilToDays(...to));

	it('counts whole years, months, and days', () => {
		expect(between([2000, 1, 1], [2002, 4, 6])).toEqual({ years: 2, months: 3, days: 5 });
	});

	it('counts a month from 31 January only once the next month reaches day 31 or ends', () => {
		expect(between([2023, 1, 31], [2023, 3, 1])).toEqual({ years: 0, months: 1, days: 1 });
		expect(between([2023, 1, 31], [2023, 2, 28])).toEqual({ years: 0, months: 0, days: 28 });
	});

	it('counts a leap year as one year of 366 days', () => {
		expect(between([2024, 1, 1], [2025, 1, 1])).toEqual({ years: 1, months: 0, days: 0 });
		expect(between([2024, 2, 1], [2024, 3, 1])).toEqual({ years: 0, months: 1, days: 0 });
	});

	it('counts across the 1 BC ↔ 1 AD boundary', () => {
		expect(between([0, 7, 1], [1, 7, 1])).toEqual({ years: 1, months: 0, days: 0 });
	});

	it('treats dates as the same only when precision and period match', () => {
		expect(isSameDate({ year: 5, precision: 'year' }, { year: 5, precision: 'year' })).toBe(true);
		expect(
			isSameDate({ year: 5, precision: 'year' }, { year: 5, month: 1, precision: 'month' })
		).toBe(false);
		expect(isSameDate({ year: 5, precision: 'year' }, { year: 6, precision: 'year' })).toBe(false);
	});

	it('builds dates of each precision from a day number', () => {
		const d = civilToDays(-500, 7, 4);
		expect(fromDayNumber(d, 'year')).toEqual({ year: -500, precision: 'year' });
		expect(fromDayNumber(d, 'month')).toEqual({ year: -500, month: 7, precision: 'month' });
		expect(fromDayNumber(d, 'day')).toEqual({ year: -500, month: 7, day: 4, precision: 'day' });
	});
});
