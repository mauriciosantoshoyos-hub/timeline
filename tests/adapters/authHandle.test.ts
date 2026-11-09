import type { RequestEvent } from '@sveltejs/kit';
import { describe, expect, it, vi } from 'vitest';
import { makeAuthHandle, SESSION_COOKIE } from '../../src/lib/server/authHandle';
import { makeAuthentication, type Authentication } from '../../src/lib/services/authentication';

const auth = () =>
	makeAuthentication({
		clock: { now: () => 1000 },
		cookieSecure: true,
		crypto: {
			verifyPassword: async () => false,
			createSession: () => 'fixture-session',
			verifySession: (token) => token === 'fixture-session'
		}
	});

const requestEvent = ({
	path = '/',
	token,
	method = 'GET',
	origin
}: {
	path?: string;
	token?: string;
	method?: string;
	origin?: string;
} = {}): RequestEvent => {
	const url = new URL(path, 'https://203.0.113.10');
	return {
		url,
		request: new Request(url, { method, headers: origin ? { Origin: origin } : {} }),
		cookies: { get: () => token },
		locals: {}
	} as unknown as RequestEvent;
};

const invoke = async (
	authentication: Authentication,
	options?: Parameters<typeof requestEvent>[0]
) => {
	const event = requestEvent(options);
	const resolve = vi.fn(async () => new Response('private fixture'));
	const response = await makeAuthHandle(() => authentication)({ event, resolve });
	return { event, resolve, response };
};

describe('authentication request guard', () => {
	it('redirects unauthenticated pages to the login page', async () => {
		const { response, resolve } = await invoke(auth());
		expect(response.status).toBe(303);
		expect(response.headers.get('location')).toBe('/login');
		expect(response.headers.get('cache-control')).toBe('no-store');
		expect(resolve).not.toHaveBeenCalled();
		expect(SESSION_COOKIE).toBe('timeline_session');
	});

	it('returns an uncached 401 rather than login HTML for APIs and files', async () => {
		for (const path of [
			'/api',
			'/api/timelines',
			'/api/backups',
			'/uploads',
			'/uploads/private.txt'
		]) {
			const { response, resolve } = await invoke(auth(), { path });
			expect(response.status, path).toBe(401);
			expect(response.headers.get('cache-control')).toBe('no-store');
			expect(resolve).not.toHaveBeenCalled();
		}
	});

	it('rejects forged sessions and lets valid sessions access protected content', async () => {
		expect((await invoke(auth(), { token: 'forged-fixture' })).response.status).toBe(303);
		const { response, event, resolve } = await invoke(auth(), { token: 'fixture-session' });
		expect(response.status).toBe(200);
		expect(resolve).toHaveBeenCalledOnce();
		expect(event.locals.authentication).toEqual({ required: true, authenticated: true });
		expect(response.headers.get('cache-control')).toBe('no-store');
	});

	it('permits the login page and public UI assets, but not similarly prefixed private paths', async () => {
		for (const path of ['/login', '/_app/immutable/client.js', '/fonts/font.woff2', '/favicon.ico'])
			expect((await invoke(auth(), { path })).response.status, path).toBe(200);
		for (const path of ['/login-extra', '/_app-private'])
			expect((await invoke(auth(), { path })).response.status, path).toBe(303);
	});

	it('blocks cross-origin and originless mutations including login and logout', async () => {
		for (const path of ['/login', '/logout', '/api/timelines']) {
			for (const origin of [undefined, 'https://untrusted.invalid', 'null']) {
				const { response, resolve } = await invoke(auth(), {
					path,
					method: 'POST',
					origin,
					token: 'fixture-session'
				});
				expect(response.status).toBe(403);
				expect(resolve).not.toHaveBeenCalled();
			}
		}
		for (const method of ['POST', 'PUT', 'PATCH', 'DELETE'])
			expect(
				(await invoke(auth(), { method, token: 'fixture-session', origin: 'https://203.0.113.10' }))
					.response.status
			).toBe(200);
	});

	it('fails closed with a generic response before resolving routes when configuration is invalid', async () => {
		for (const path of ['/', '/login', '/api/timelines', '/uploads/private.txt']) {
			const { response, resolve } = await invoke({ mode: 'unavailable' }, { path });
			expect(response.status).toBe(503);
			expect(await response.text()).toContain('Authentication is not configured');
			expect(resolve).not.toHaveBeenCalled();
		}
	});

	it('preserves explicitly disabled local behavior', async () => {
		const { event, response, resolve } = await invoke({ mode: 'disabled' });
		expect(response.status).toBe(200);
		expect(resolve).toHaveBeenCalledOnce();
		expect(event.locals.authentication).toEqual({ required: false, authenticated: false });
	});
});
