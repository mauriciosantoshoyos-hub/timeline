import type { RequestEvent } from '@sveltejs/kit';
import { describe, expect, it, vi } from 'vitest';
import { makeLoginAction, makeLogoutAction } from '../../src/lib/server/authActions';
import { makeAuthentication, type Authentication } from '../../src/lib/services/authentication';

const auth = () =>
	makeAuthentication({
		clock: { now: () => 1000 },
		cookieSecure: true,
		crypto: {
			verifyPassword: async (password) => password === 'test-fixture-password',
			createSession: () => 'signed-fixture',
			verifySession: () => false
		}
	});

const event = (
	password = 'test-fixture-password',
	body: BodyInit = new URLSearchParams({ password })
) => {
	const cookies = { set: vi.fn(), delete: vi.fn() };
	const headers = vi.fn();
	const input = {
		request: new Request('https://203.0.113.10/login', {
			method: 'POST',
			body
		}),
		cookies,
		getClientAddress: () => 'client-a',
		setHeaders: headers
	} as unknown as RequestEvent;
	return { input, cookies, headers };
};

describe('authentication form actions', () => {
	it('sets a host-only, HttpOnly, secure, one-day cookie after correct login', async () => {
		const { input, cookies } = event();
		await expect(makeLoginAction(auth)(input)).rejects.toMatchObject({
			status: 303,
			location: '/'
		});
		expect(cookies.set).toHaveBeenCalledWith('timeline_session', 'signed-fixture', {
			path: '/',
			httpOnly: true,
			secure: true,
			sameSite: 'lax',
			maxAge: 86_400
		});
	});

	it('does not echo or store an incorrect password', async () => {
		const { input, cookies } = event('incorrect-fixture');
		const result = await makeLoginAction(auth)(input);
		expect(result).toMatchObject({
			status: 401,
			data: { error: 'Incorrect password. Try again.' }
		});
		expect(JSON.stringify(result)).not.toContain('incorrect-fixture');
		expect(cookies.set).not.toHaveBeenCalled();
	});

	it('rejects malformed form bodies and missing passwords', async () => {
		const { input, cookies } = event();
		input.request = new Request('https://203.0.113.10/login', {
			method: 'POST',
			body: '{bad-json'
		});
		expect(await makeLoginAction(auth)(input)).toMatchObject({ status: 400 });
		input.request = new Request('https://203.0.113.10/login', {
			method: 'POST',
			body: new URLSearchParams()
		});
		expect(await makeLoginAction(auth)(input)).toMatchObject({ status: 400 });
		expect(cookies.set).not.toHaveBeenCalled();
	});

	it('rejects oversized login request bodies before authentication', async () => {
		const { input, cookies } = event(
			'test-fixture-password',
			new URLSearchParams({ password: 'test-fixture-password', padding: 'x'.repeat(20_000) })
		);
		expect(await makeLoginAction(auth)(input)).toMatchObject({ status: 413 });
		expect(cookies.set).not.toHaveBeenCalled();
	});

	it('provides a retry hint after the client reaches the login limit', async () => {
		const authentication = auth();
		const action = makeLoginAction(() => authentication);
		for (const _ of Array.from({ length: 5 })) await action(event('incorrect-fixture').input);
		const { input, headers } = event();
		expect(await action(input)).toMatchObject({ status: 429 });
		expect(headers).toHaveBeenCalledWith({ 'retry-after': '60' });
	});

	it('expires the session cookie on POST logout and returns to the login page', async () => {
		const { input, cookies } = event();
		await expect(makeLogoutAction(auth)(input)).rejects.toMatchObject({
			status: 303,
			location: '/login'
		});
		expect(cookies.delete).toHaveBeenCalledWith('timeline_session', {
			path: '/',
			httpOnly: true,
			secure: true,
			sameSite: 'lax'
		});
	});

	it('handles disabled and unavailable modes defensively', async () => {
		for (const makeAction of [makeLoginAction, makeLogoutAction]) {
			const disabled: Authentication = { mode: 'disabled' };
			await expect(makeAction(() => disabled)(event().input)).rejects.toMatchObject({
				status: 303,
				location: '/'
			});
			const unavailable: Authentication = { mode: 'unavailable' };
			expect(await makeAction(() => unavailable)(event().input)).toMatchObject({ status: 503 });
		}
	});
});
