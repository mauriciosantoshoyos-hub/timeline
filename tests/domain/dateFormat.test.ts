import { describe, expect, it } from 'vitest';
import {
	formatDate,
	formatDuration,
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

	it('formats durations with singular and plural units', () => {
		expect(formatDuration({ amount: 1, unit: 'years' })).toBe('1 year');
		expect(formatDuration({ amount: 3, unit: 'days' })).toBe('3 days');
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
