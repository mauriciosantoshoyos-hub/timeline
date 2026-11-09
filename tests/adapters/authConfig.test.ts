import { describe, expect, it } from 'vitest';
import { readAuthConfig } from '../../src/lib/server/authConfig';

const production = {
	NODE_ENV: 'production',
	AUTH_PASSWORD_HASH: `scrypt$${'01'.repeat(16)}$${'02'.repeat(32)}`,
	AUTH_SESSION_SECRET: 'test-fixture-secret-at-least-32-characters'
};

describe('authentication configuration', () => {
	it('disables authentication by default only outside production', () => {
		expect(readAuthConfig({})).toEqual({ ok: true, value: { mode: 'disabled' } });
		expect(readAuthConfig({ NODE_ENV: 'production' })).toMatchObject({ ok: false });
	});

	it('requires valid production credentials and defaults to secure cookies', () => {
		expect(readAuthConfig(production)).toEqual({
			ok: true,
			value: {
				mode: 'required',
				passwordHash: production.AUTH_PASSWORD_HASH,
				sessionSecret: production.AUTH_SESSION_SECRET,
				cookieSecure: true
			}
		});
	});

	it('allows explicitly disabled authentication for local production operation', () => {
		expect(readAuthConfig({ NODE_ENV: 'production', AUTH_MODE: 'disabled' })).toEqual({
			ok: true,
			value: { mode: 'disabled' }
		});
	});

	it('rejects invalid modes, hashes, secrets, flags, and origins without revealing their values', () => {
		for (const override of [
			{ AUTH_MODE: 'typo' },
			{ AUTH_PASSWORD_HASH: 'sensitive-invalid-fixture' },
			{ AUTH_SESSION_SECRET: 'sensitive-short-fixture' },
			{ AUTH_SESSION_SECRET: ' '.repeat(40) },
			{ AUTH_COOKIE_SECURE: 'typo' },
			{ ORIGIN: 'not-an-origin' }
		]) {
			const result = readAuthConfig({ ...production, ...override });
			expect(result.ok).toBe(false);
			expect(JSON.stringify(result)).not.toContain(Object.values(override)[0]);
		}
	});

	it('permits insecure cookies only for explicit loopback origins', () => {
		for (const ORIGIN of ['http://localhost:4178', 'http://127.0.0.1:4178', 'http://[::1]:4178'])
			expect(readAuthConfig({ ...production, AUTH_COOKIE_SECURE: 'false', ORIGIN })).toMatchObject({
				ok: true,
				value: { cookieSecure: false }
			});
		for (const ORIGIN of [undefined, 'http://203.0.113.10', 'https://example.invalid'])
			expect(readAuthConfig({ ...production, AUTH_COOKIE_SECURE: 'false', ORIGIN })).toMatchObject({
				ok: false
			});
	});
});
