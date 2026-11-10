import { describe, expect, it, vi } from 'vitest';
import { err, ok } from '../../src/lib/domain/result';
import { readAuthConfig, type AuthConfigDeps } from '../../src/lib/server/authConfig';

const HASH = `scrypt$${'01'.repeat(16)}$${'02'.repeat(32)}`;
const SECRET = 'test-fixture-secret-at-least-32-characters';
const GENERATED = 'generated-fixture-secret-at-least-32-chars';
const PASSWORD = 'fixture-password-long';

const deps = (overrides: Partial<AuthConfigDeps> = {}): AuthConfigDeps => ({
	readFile: vi.fn(() => ok(`${PASSWORD}\n`)),
	loadSessionSecret: vi.fn(() => ok(GENERATED)),
	hashPassword: vi.fn((password: string, secret: string) => `hashed(${password},${secret})`),
	...overrides
});

const production = {
	NODE_ENV: 'production',
	AUTH_PASSWORD_HASH: HASH,
	AUTH_SESSION_SECRET: SECRET
};

describe('authentication configuration', () => {
	it('disables authentication by default only outside production and without a password', () => {
		expect(readAuthConfig({}, deps())).toEqual({ ok: true, value: { mode: 'disabled' } });
		expect(readAuthConfig({ NODE_ENV: 'production' }, deps())).toMatchObject({ ok: false });
	});

	it('requires a login as soon as a password is configured, even in development', () => {
		expect(readAuthConfig({ TIMELINE_PASSWORD: PASSWORD }, deps())).toMatchObject({
			ok: true,
			value: { mode: 'required' }
		});
	});

	it('accepts a pre-generated hash and secret, with automatic cookie security', () => {
		expect(readAuthConfig(production, deps())).toEqual({
			ok: true,
			value: { mode: 'required', passwordHash: HASH, sessionSecret: SECRET, cookieSecure: 'auto' }
		});
	});

	it('hashes a password file with a secret generated in the data directory', () => {
		const d = deps();
		const result = readAuthConfig({ TIMELINE_PASSWORD_FILE: '/run/secrets/pw' }, d);
		expect(d.readFile).toHaveBeenCalledWith('/run/secrets/pw');
		expect(result).toEqual({
			ok: true,
			value: {
				mode: 'required',
				passwordHash: `hashed(${PASSWORD},${GENERATED})`,
				sessionSecret: GENERATED,
				cookieSecure: 'auto'
			}
		});
	});

	it('hashes a plain password variable and prefers an explicit session secret', () => {
		const d = deps();
		const result = readAuthConfig({ TIMELINE_PASSWORD: PASSWORD, AUTH_SESSION_SECRET: SECRET }, d);
		expect(d.loadSessionSecret).not.toHaveBeenCalled();
		expect(result).toMatchObject({
			ok: true,
			value: { passwordHash: `hashed(${PASSWORD},${SECRET})`, sessionSecret: SECRET }
		});
	});

	it('allows explicitly disabled authentication for local production operation', () => {
		expect(readAuthConfig({ NODE_ENV: 'production', AUTH_MODE: 'disabled' }, deps())).toEqual({
			ok: true,
			value: { mode: 'disabled' }
		});
	});

	it('explains how to set a password when none is configured', () => {
		const result = readAuthConfig({ NODE_ENV: 'production' }, deps());
		expect(result).toMatchObject({ ok: false });
		expect(JSON.stringify(result)).toContain('TIMELINE_PASSWORD_FILE');
	});

	it('rejects more than one password source', () => {
		const result = readAuthConfig({ ...production, TIMELINE_PASSWORD: PASSWORD }, deps());
		expect(result).toMatchObject({ ok: false, error: expect.stringContaining('only one') });
	});

	it('rejects short, multi-line and oversized passwords without revealing them', () => {
		for (const password of ['short-pw', 'line-one-fixture\nline-two', 'é'.repeat(513)]) {
			const fromVariable = readAuthConfig({ TIMELINE_PASSWORD: password }, deps());
			const fromFile = readAuthConfig(
				{ TIMELINE_PASSWORD_FILE: '/pw' },
				deps({ readFile: () => ok(password) })
			);
			for (const result of [fromVariable, fromFile]) {
				expect(result.ok).toBe(false);
				expect(JSON.stringify(result)).not.toContain(password.slice(0, 8));
			}
		}
	});

	it('reports an unreadable password file or session secret', () => {
		expect(
			readAuthConfig(
				{ TIMELINE_PASSWORD_FILE: '/missing' },
				deps({ readFile: () => err('no file') })
			)
		).toEqual({ ok: false, error: 'no file' });
		expect(
			readAuthConfig(
				{ TIMELINE_PASSWORD: PASSWORD },
				deps({ loadSessionSecret: () => err('read-only') })
			)
		).toEqual({ ok: false, error: 'read-only' });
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
			const result = readAuthConfig({ ...production, ...override }, deps());
			expect(result.ok).toBe(false);
			expect(JSON.stringify(result)).not.toContain(Object.values(override)[0]);
		}
	});

	it('honours an explicit always-secure cookie setting', () => {
		expect(readAuthConfig({ ...production, AUTH_COOKIE_SECURE: 'true' }, deps())).toMatchObject({
			value: { cookieSecure: true }
		});
	});

	it('permits always-insecure cookies only for explicit loopback origins', () => {
		for (const ORIGIN of ['http://localhost:4178', 'http://127.0.0.1:4178', 'http://[::1]:4178'])
			expect(
				readAuthConfig({ ...production, AUTH_COOKIE_SECURE: 'false', ORIGIN }, deps())
			).toMatchObject({ ok: true, value: { cookieSecure: false } });
		for (const ORIGIN of [undefined, 'http://203.0.113.10', 'https://example.invalid'])
			expect(
				readAuthConfig({ ...production, AUTH_COOKIE_SECURE: 'false', ORIGIN }, deps())
			).toMatchObject({ ok: false });
	});
});
