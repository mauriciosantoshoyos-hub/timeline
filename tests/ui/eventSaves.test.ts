import { describe, expect, it } from 'vitest';
import { err, ok, type Result } from '../../src/lib/domain/result';
import type { TimelineEvent } from '../../src/lib/domain/model';
import { makeEventSaver } from '../../src/lib/ui/eventSaves';
import { makeEvent } from '../builders';

type Pending = { sent: TimelineEvent; resolve: (result: Result<TimelineEvent>) => void };

/** A fake server whose responses are released by the test, in any order. */
const setup = (initial = makeEvent({ id: 'e', title: 'Old', summary: '' })) => {
	let shown: TimelineEvent[] = [initial];
	const pending: Pending[] = [];
	const errors: string[] = [];
	const saver = makeEventSaver({
		read: () => shown,
		write: (events) => (shown = events),
		send: (event) => new Promise((resolve) => pending.push({ sent: event, resolve })),
		fail: (message) => errors.push(message)
	});
	const settle = async () => {
		for (let i = 0; i < 5; i++) await Promise.resolve();
	};
	const removeAll = () => (shown = []);
	return { saver, pending, errors, settle, removeAll, shown: () => shown };
};

describe('event saver', () => {
	it('shows an edit immediately and sends one save at a time', async () => {
		const s = setup();
		void s.saver.update('e', { title: 'New' });
		void s.saver.update('e', { summary: 'Later' });
		expect(s.shown()[0]).toMatchObject({ title: 'New', summary: 'Later' });
		await s.settle();
		expect(s.pending).toHaveLength(1);
	});

	it('keeps an earlier edit when a later edit is saved after it', async () => {
		const s = setup();
		const first = s.saver.update('e', { title: 'New' });
		const second = s.saver.update('e', { summary: 'Later' });
		await s.settle();
		s.pending[0].resolve(ok(s.pending[0].sent));
		await first;
		await s.settle();
		expect(s.pending[1].sent).toMatchObject({ title: 'New', summary: 'Later' });
		s.pending[1].resolve(ok(s.pending[1].sent));
		expect(await second).toBe(true);
		expect(s.shown()[0]).toMatchObject({ title: 'New', summary: 'Later' });
	});

	it('reverts only the rejected edit and still saves later edits', async () => {
		const s = setup();
		const first = s.saver.update('e', { title: 'Rejected' });
		const second = s.saver.update('e', { summary: 'Kept' });
		await s.settle();
		s.pending[0].resolve(err('Date out of range.'));
		expect(await first).toBe(false);
		expect(s.errors).toEqual(['Date out of range.']);
		expect(s.shown()[0]).toMatchObject({ title: 'Old', summary: 'Kept' });
		await s.settle();
		expect(s.pending[1].sent).toMatchObject({ title: 'Old', summary: 'Kept' });
		s.pending[1].resolve(ok(s.pending[1].sent));
		expect(await second).toBe(true);
	});

	it('shows the server copy once all saves finish', async () => {
		const s = setup();
		const saved = s.saver.update('e', { title: '  Spaced  ' });
		await s.settle();
		s.pending[0].resolve(ok({ ...s.pending[0].sent, title: 'Spaced' }));
		await saved;
		expect(s.shown()[0].title).toBe('Spaced');
	});

	it('ignores edits to an event that is not shown', async () => {
		const s = setup();
		expect(await s.saver.update('missing', { title: 'X' })).toBe(false);
		expect(s.pending).toHaveLength(0);
	});

	it('does not bring back an event removed while its save was pending', async () => {
		const s = setup();
		const saved = s.saver.update('e', { title: 'New' });
		await s.settle();
		s.removeAll();
		s.pending[0].resolve(ok(s.pending[0].sent));
		await saved;
		expect(s.shown()).toEqual([]);
	});
});
