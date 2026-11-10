import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import EventWhen from '../../src/lib/ui/EventWhen.svelte';
import { createSectionState } from '../../src/lib/ui/sectionState.svelte';
import { makeEvent, year } from '../builders';

afterEach(cleanup);

const memoryStorage = (initial: Record<string, string> = {}) => {
	const data = new Map(Object.entries(initial));
	return {
		getItem: (key: string) => data.get(key) ?? null,
		setItem: (key: string, value: string) => void data.set(key, value),
		data
	};
};

describe('collapsible panel sections', () => {
	it('starts with every section open', () => {
		const sections = createSectionState(memoryStorage());
		expect(sections.isOpen('when')).toBe(true);
	});

	it('remembers a collapsed section for every event and the next visit', () => {
		const storage = memoryStorage();
		createSectionState(storage).toggle('details');
		const later = createSectionState(storage);
		expect(later.isOpen('details')).toBe(false);
		expect(later.isOpen('when')).toBe(true);
		later.toggle('details');
		expect(createSectionState(storage).isOpen('details')).toBe(true);
	});

	it('ignores unreadable saved state and works without storage', () => {
		const broken = memoryStorage({ 'timeline:collapsed-sections': '{oops' });
		expect(createSectionState(broken).isOpen('when')).toBe(true);
		const wrongShape = memoryStorage({ 'timeline:collapsed-sections': '{"when":true}' });
		expect(createSectionState(wrongShape).isOpen('when')).toBe(true);
		const none = createSectionState(null);
		none.toggle('when');
		expect(none.isOpen('when')).toBe(false);
	});
});

describe('event dates editor', () => {
	it('shows the calculated duration, including the whole end year', () => {
		render(EventWhen, {
			event: makeEvent({ start: year(1914), end: year(1918) }),
			warning: null,
			onchange: vi.fn()
		});
		expect(screen.getByTestId('event-duration')).toHaveTextContent('5 years');
	});

	it('describes a single moment and shows a non-blocking parent warning', () => {
		render(EventWhen, { event: makeEvent(), warning: 'Outside parent', onchange: vi.fn() });
		expect(screen.getByTestId('event-duration')).toHaveTextContent('A single moment');
		expect(screen.getByRole('status')).toHaveTextContent('Outside parent');
	});

	it('moves the end along when the start passes it', async () => {
		const onchange = vi.fn();
		render(EventWhen, {
			event: makeEvent({ start: year(10), end: year(12) }),
			warning: null,
			onchange
		});
		await fireEvent.change(screen.getByLabelText('Start date year'), { target: { value: '20' } });
		expect(onchange).toHaveBeenLastCalledWith({ start: year(20), end: year(20) });
		await fireEvent.change(screen.getByLabelText('Start date year'), { target: { value: '11' } });
		expect(onchange).toHaveBeenLastCalledWith({ start: year(11), end: year(12) });
	});

	it('changes only the end when the end is edited', async () => {
		const onchange = vi.fn();
		render(EventWhen, { event: makeEvent({ start: year(10) }), warning: null, onchange });
		await fireEvent.change(screen.getByLabelText('End date year'), { target: { value: '15' } });
		expect(onchange).toHaveBeenLastCalledWith({ start: year(10), end: year(15) });
	});
});
