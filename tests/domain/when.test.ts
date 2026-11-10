import { describe, expect, it } from 'vitest';
import { describeWhen, eventDuration } from '../../src/lib/domain/when';
import { day, month, year } from '../builders';

describe('event duration', () => {
	it('has no duration for a single moment', () => {
		expect(eventDuration({ start: year(1914), end: year(1914) })).toBeNull();
		expect(describeWhen({ start: day(1066, 10, 14), end: day(1066, 10, 14) })).toBe(
			'14 Oct 1066 AD'
		);
	});

	it('includes the whole end year for a year-only end', () => {
		expect(eventDuration({ start: year(1914), end: year(1918) })).toBe('5 years');
		expect(describeWhen({ start: year(1914), end: year(1918) })).toBe(
			'1914 AD – 1918 AD · 5 years'
		);
	});

	it('includes the end day itself', () => {
		expect(eventDuration({ start: day(2000, 1, 1), end: day(2000, 1, 1) })).toBeNull();
		expect(eventDuration({ start: day(2000, 1, 1), end: day(2000, 1, 2) })).toBe('2 days');
	});

	it('combines years, months, and days across mixed precisions', () => {
		expect(eventDuration({ start: day(2000, 1, 1), end: day(2002, 4, 5) })).toBe(
			'2 years, 3 months, 5 days'
		);
		expect(eventDuration({ start: year(2000), end: month(2000, 3) })).toBe('3 months');
	});

	it('counts the 1 BC ↔ 1 AD boundary without a year 0 gap', () => {
		expect(eventDuration({ start: year(0), end: year(1) })).toBe('2 years');
	});

	it('counts a whole leap year as one year', () => {
		expect(eventDuration({ start: day(2024, 1, 1), end: day(2024, 12, 31) })).toBe('1 year');
	});
});
