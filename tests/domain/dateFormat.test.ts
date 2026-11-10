import { describe, expect, it } from 'vitest';
import {
	formatDate,
	formatElapsed,
	formatTimestamp,
	formatYear,
	monthName,
	toAstronomicalYear,
	toDisplayYear
} from '../../src/lib/domain/dateFormat';

describe('date formatting', () => {
	it('shows astronomical years as BC/AD', () => {
		expect(formatYear(1)).toBe('1 AD');
		expect(formatYear(0)).toBe('1 BC');
		expect(formatYear(-19999)).toBe('20000 BC');
	});

	it('formats each precision', () => {
		expect(formatDate({ year: -43, precision: 'year' })).toBe('44 BC');
		expect(formatDate({ year: 1066, month: 10, precision: 'month' })).toBe('Oct 1066 AD');
		expect(formatDate({ year: 1066, month: 10, day: 14, precision: 'day' })).toBe('14 Oct 1066 AD');
	});

	it('defaults a missing month to January', () => {
		expect(formatDate({ year: 5, precision: 'month' })).toBe('Jan 5 AD');
	});

	it('formats elapsed time with singular and plural units, leaving out zero parts', () => {
		expect(formatElapsed({ years: 2, months: 3, days: 5 })).toBe('2 years, 3 months, 5 days');
		expect(formatElapsed({ years: 1, months: 0, days: 1 })).toBe('1 year, 1 day');
		expect(formatElapsed({ years: 0, months: 1, days: 0 })).toBe('1 month');
		expect(formatElapsed({ years: 0, months: 0, days: 0 })).toBe('0 days');
	});

	it('names months', () => {
		expect(monthName(12)).toBe('Dec');
	});

	it('converts between display and astronomical years', () => {
		expect(toAstronomicalYear(1, 'BC')).toBe(0);
		expect(toAstronomicalYear(44, 'BC')).toBe(-43);
		expect(toAstronomicalYear(2000, 'AD')).toBe(2000);
		expect(toDisplayYear(0)).toEqual({ displayYear: 1, era: 'BC' });
		expect(toDisplayYear(5)).toEqual({ displayYear: 5, era: 'AD' });
	});

	it('formats wall-clock timestamps in UTC', () => {
		expect(formatTimestamp(Date.UTC(2026, 9, 27, 14, 5))).toBe('2026-10-27 14:05');
	});
});
