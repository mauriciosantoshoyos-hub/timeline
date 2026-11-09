import { describe, expect, it } from 'vitest';
import { makeAuthentication, SESSION_LIFETIME_MS } from '../../src/lib/services/authentication';

const fixture = () => {
	const time = { now: 1_700_000_000_000 };
	const issued: number[] = [];
	const auth = makeAuthentication({
		clock: { now: () => time.now },
		crypto: {
			verifyPassword: async (password) => password === 'test-fixture-password',
			createSession: (expiresAt) => {
				issued.push(expiresAt);
				return 'signed-test-session';
			},
			verifySession: (token, now) => token === 'signed-test-session' && now < time.now + 1
		},
		cookieSecure: true
	});
	return { auth, time, issued };
};

describe('shared-password authentication', () => {
	it('issues a one-day session after a correct password', async () => {
		const { auth, time, issued } = fixture();
		expect(
			await auth.login({ password: 'test-fixture-password', clientAddress: 'client-a' })
		).toEqual({
			ok: true,
			token: 'signed-test-session'
		});
		expect(issued).toEqual([time.now + SESSION_LIFETIME_MS]);
		expect(auth.mode).toBe('required');
		expect(auth.cookieSecure).toBe(true);
		expect(auth.isSessionValid('signed-test-session')).toBe(true);
	});

	it('does not issue a session for an incorrect password', async () => {
		const { auth, issued } = fixture();
		expect(
			await auth.login({ password: 'incorrect-fixture', clientAddress: 'client-a' })
		).toMatchObject({
			ok: false,
			status: 401
		});
		expect(issued).toEqual([]);
	});

	it('rejects missing or oversized passwords before password verification', async () => {
		const { auth, issued } = fixture();
		for (const password of [null, '', 'x'.repeat(1025), 'é'.repeat(513)]) {
			expect(await auth.login({ password, clientAddress: 'client-a' })).toMatchObject({
				ok: false,
				status: 400
			});
		}
		expect(issued).toEqual([]);
	});

	it('limits each client to five password attempts per minute', async () => {
		const { auth, time } = fixture();
		const input = { password: 'wrong-fixture', clientAddress: 'client-a' };
		for (const _ of Array.from({ length: 5 })) await auth.login(input);
		expect(await auth.login(input)).toMatchObject({ ok: false, status: 429 });
		expect(await auth.login({ ...input, clientAddress: 'client-b' })).toMatchObject({
			status: 401
		});
		time.now += 60_000;
		expect(await auth.login(input)).toMatchObject({ status: 401 });
	});

	it('bounds total attempts and client tracking across changing addresses', async () => {
		const { auth } = fixture();
		for (const index of Array.from({ length: 60 }, (_, i) => i))
			await auth.login({ password: 'wrong-fixture', clientAddress: `client-${index}` });
		expect(
			await auth.login({ password: 'test-fixture-password', clientAddress: 'new-client' })
		).toMatchObject({ ok: false, status: 429 });
	});

	it('bounds concurrent password derivations and releases slots after an error', async () => {
		const pending: Array<(valid: boolean) => void> = [];
		const auth = makeAuthentication({
			clock: { now: () => 1000 },
			cookieSecure: false,
			crypto: {
				verifyPassword: (password) =>
					password === 'throw-fixture'
						? Promise.reject(new Error('verifier failed'))
						: new Promise<boolean>((resolve) => pending.push(resolve)),
				createSession: () => 'token',
				verifySession: () => false
			}
		});
		const first = auth.login({ password: 'fixture-one', clientAddress: 'a' });
		const second = auth.login({ password: 'fixture-two', clientAddress: 'b' });
		expect(await auth.login({ password: 'fixture-three', clientAddress: 'c' })).toMatchObject({
			ok: false,
			status: 429
		});
		pending.forEach((resolve) => resolve(false));
		await Promise.all([first, second]);
		await expect(auth.login({ password: 'throw-fixture', clientAddress: 'd' })).rejects.toThrow(
			'verifier failed'
		);
		const last = auth.login({ password: 'fixture-four', clientAddress: 'e' });
		pending.at(-1)!(true);
		expect(await last).toEqual({ ok: true, token: 'token' });
	});
});
