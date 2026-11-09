import { expect, test } from '@playwright/test';
import { request as httpRequest } from 'node:http';

const ORIGIN = 'http://127.0.0.1:4178';
const LOGIN_BODY_LIMIT = 16 * 1024;

type LoginResponse = { status: number; cookies: string[]; location: string | undefined };

const chunkedLogin = (body: string, path = '/login'): Promise<LoginResponse> =>
	new Promise((resolve, reject) => {
		const request = httpRequest(
			`${ORIGIN}${path}`,
			{
				method: 'POST',
				headers: {
					Origin: ORIGIN,
					Accept: 'text/html',
					'Content-Type': 'application/x-www-form-urlencoded',
					'Transfer-Encoding': 'chunked'
				},
				timeout: 5000
			},
			(response) => {
				response.resume();
				response.on('error', reject);
				response.on('end', () =>
					resolve({
						status: response.statusCode ?? 0,
						cookies: response.headers['set-cookie'] ?? [],
						location: response.headers.location
					})
				);
			}
		);
		request.on('error', reject);
		request.on('timeout', () => request.destroy(new Error('Chunked login request timed out.')));
		const split = Math.min(8192, Math.ceil(body.length / 2));
		request.write(body.slice(0, split));
		request.end(body.slice(split));
	});

test('production returns 413 for oversized chunked login bodies without resetting', async () => {
	const prefix = 'password=test-fixture-password-only&padding=';
	const body = prefix + 'x'.repeat(LOGIN_BODY_LIMIT + 1);
	expect((await chunkedLogin(body)).status).toBe(413);
});

test('production accepts a valid small chunked login and issues a usable session', async ({
	request
}) => {
	const body = new URLSearchParams({ password: 'test-fixture-password-only' }).toString();
	const response = await chunkedLogin(body);
	expect(response.status).toBe(303);
	expect(response.location).toBe('/');
	expect(response.cookies).toHaveLength(1);
	const cookie = response.cookies.map((value) => value.split(';')[0]).join('; ');
	const protectedResponse = await request.get('/api/timelines', { headers: { Cookie: cookie } });
	expect(protectedResponse.status()).toBe(200);
});

test('production normalizes trailing-slash login before applying the action body limit', async () => {
	const body = 'padding=' + 'x'.repeat(LOGIN_BODY_LIMIT + 1);
	const response = await chunkedLogin(body, '/login/');
	expect(response.status).toBe(308);
	const redirectedURL = new URL(response.location ?? '', `${ORIGIN}/login/`);
	expect(redirectedURL.href).toBe(`${ORIGIN}/login`);
	expect(response.cookies).toHaveLength(0);
	const redirectedResponse = await chunkedLogin(body, redirectedURL.pathname);
	expect(redirectedResponse.status).toBe(413);
	expect(redirectedResponse.cookies).toHaveLength(0);
});
