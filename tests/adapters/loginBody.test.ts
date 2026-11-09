import { describe, expect, it, vi } from 'vitest';
import { LOGIN_BODY_LIMIT, readLoginForm } from '../../src/lib/server/loginBody';

const requestWithBody = (body: BodyInit, headers?: HeadersInit) =>
	new Request('http://localhost/login', {
		method: 'POST',
		headers: {
			'content-type': 'application/x-www-form-urlencoded',
			...Object.fromEntries(new Headers(headers))
		},
		body
	});

const streamedRequest = (chunks: Uint8Array[]) => {
	const body = new ReadableStream<Uint8Array>({
		start(controller) {
			for (const chunk of chunks) controller.enqueue(chunk);
			controller.close();
		}
	});
	return new Request('http://localhost/login', {
		method: 'POST',
		headers: { 'content-type': 'application/x-www-form-urlencoded' },
		body,
		duplex: 'half'
	} as RequestInit & { duplex: 'half' });
};

describe('bounded login form parsing', () => {
	it('rejects an oversized URL-encoded body before parsing', async () => {
		const body = new URLSearchParams({ password: 'ok', padding: 'x'.repeat(LOGIN_BODY_LIMIT) });
		expect(await readLoginForm(requestWithBody(body))).toEqual({ kind: 'too-large' });
	});

	it('accepts a valid form exactly at the byte limit', async () => {
		const prefix = 'password=ok&padding=';
		const body = prefix + 'x'.repeat(LOGIN_BODY_LIMIT - Buffer.byteLength(prefix));
		const result = await readLoginForm(requestWithBody(body));
		expect(result).toMatchObject({ kind: 'form', password: 'ok' });
	});

	it('accepts 1024-byte passwords in URL-encoded and multipart forms', async () => {
		const password = 'x'.repeat(1024);
		const urlEncoded = await readLoginForm(requestWithBody(new URLSearchParams({ password })));
		const multipart = new FormData();
		multipart.set('password', password);
		const multipartResult = await readLoginForm(
			new Request('http://localhost/login', { method: 'POST', body: multipart })
		);
		expect(urlEncoded).toMatchObject({ kind: 'form', password });
		expect(multipartResult).toMatchObject({ kind: 'form', password });
	});

	it('rejects oversized streamed bodies without a Content-Length header', async () => {
		const body = new TextEncoder().encode('password=ok&padding=' + 'x'.repeat(LOGIN_BODY_LIMIT));
		const request = streamedRequest([body.slice(0, 8000), body.slice(8000)]);
		expect(request.headers.has('content-length')).toBe(false);
		expect(await readLoginForm(request)).toEqual({ kind: 'too-large' });
	});

	it('does not cancel the incoming body stream after the cap is exceeded', async () => {
		const cancel = vi.fn();
		const body = new ReadableStream<Uint8Array>({
			start(controller) {
				controller.enqueue(new Uint8Array(LOGIN_BODY_LIMIT + 1));
			},
			cancel
		});
		const request = new Request('http://localhost/login', {
			method: 'POST',
			headers: { 'content-type': 'application/x-www-form-urlencoded' },
			body,
			duplex: 'half'
		} as RequestInit & { duplex: 'half' });
		expect(await readLoginForm(request)).toEqual({ kind: 'too-large' });
		expect(cancel).not.toHaveBeenCalled();
	});

	it('ignores invalid and dishonest Content-Length values', async () => {
		const invalid = requestWithBody('password=ok', { 'content-length': 'invalid' });
		const dishonest = requestWithBody('password=ok&padding=' + 'x'.repeat(LOGIN_BODY_LIMIT), {
			'content-length': '1'
		});
		expect(invalid.headers.get('content-length')).toBe('invalid');
		expect(dishonest.headers.get('content-length')).toBe('1');
		expect((await readLoginForm(invalid)).kind).toBe('form');
		expect(await readLoginForm(dishonest)).toEqual({ kind: 'too-large' });
	});

	it('returns malformed forms as invalid input', async () => {
		const result = await readLoginForm(
			new Request('http://localhost/login', { method: 'POST', body: '{bad-json' })
		);
		expect(result).toEqual({ kind: 'malformed' });
	});
});
