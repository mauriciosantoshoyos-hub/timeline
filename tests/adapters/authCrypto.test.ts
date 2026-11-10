import { Buffer } from 'node:buffer';
import { scryptSync } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { hashPassword, makeAuthCrypto } from '../../src/lib/adapters/authCrypto';

const salt = '00112233445566778899aabbccddeeff';
const password = 'fixture-password';
const passwordHash = `scrypt$${salt}$${scryptSync(password, Buffer.from(salt, 'hex'), 32).toString('hex')}`;
const sessionSecret = 'fixture-session-secret-with-more-than-thirty-two-characters';

describe('auth crypto', () => {
	it('verifies a password against the configured scrypt hash', async () => {
		const authCrypto = makeAuthCrypto({ passwordHash, sessionSecret });

		expect(await authCrypto.verifyPassword(password)).toBe(true);
	});

	it('rejects incorrect, empty, and oversized passwords', async () => {
		const authCrypto = makeAuthCrypto({ passwordHash, sessionSecret });

		expect(await authCrypto.verifyPassword('wrong-password')).toBe(false);
		expect(await authCrypto.verifyPassword('')).toBe(false);
		expect(await authCrypto.verifyPassword('é'.repeat(513))).toBe(false);
	});

	it('rejects malformed password hash configuration without exposing it', () => {
		const invalidHash = 'private-hash-value';

		expect(() => makeAuthCrypto({ passwordHash: invalidHash, sessionSecret })).toThrow(
			'Invalid password hash configuration'
		);
		expect(() => makeAuthCrypto({ passwordHash: invalidHash, sessionSecret })).toThrowError(
			expect.not.stringContaining(invalidHash)
		);
	});

	it('rejects a session secret shorter than 32 characters', () => {
		expect(() => makeAuthCrypto({ passwordHash, sessionSecret: 'short-secret' })).toThrow(
			'Invalid session secret configuration'
		);
	});

	it('rejects an unversioned hash rather than guessing its algorithm', () => {
		expect(() =>
			makeAuthCrypto({ passwordHash: passwordHash.replace('scrypt$', ''), sessionSecret })
		).toThrow('Invalid password hash configuration');
	});

	it('creates a signed expiring session and verifies it before expiry', () => {
		const authCrypto = makeAuthCrypto({ passwordHash, sessionSecret });
		const token = authCrypto.createSession(1_800_000_000_000);

		expect(token).toMatch(/^v1\.1800000000000\.[\da-f]{32}\.[\da-f]{64}$/);
		expect(authCrypto.verifySession(token, 1_799_999_999_999)).toBe(true);
	});

	it('rejects an expired session and an expiry at the current time', () => {
		const authCrypto = makeAuthCrypto({ passwordHash, sessionSecret });
		const token = authCrypto.createSession(1_800_000_000_000);

		expect(authCrypto.verifySession(token, 1_800_000_000_000)).toBe(false);
		expect(authCrypto.verifySession(token, 1_800_000_000_001)).toBe(false);
	});

	it('rejects malformed, unsafe, tampered, or incorrectly signed sessions', () => {
		const authCrypto = makeAuthCrypto({ passwordHash, sessionSecret });
		const token = authCrypto.createSession(1_800_000_000_000);
		const [version, expiry, nonce, signature] = token.split('.');
		const changedNonce = `${version}.${expiry}.${nonce === '0'.repeat(32) ? '1'.repeat(32) : '0'.repeat(32)}.${signature}`;
		const changedSignature = `${token.slice(0, -1)}${token.endsWith('0') ? '1' : '0'}`;

		for (const invalid of [
			'',
			`v2.${expiry}.${nonce}.${signature}`,
			`v1.${Number.MAX_SAFE_INTEGER + 1}.${nonce}.${signature}`,
			`v1.${expiry}.bad.${signature}`,
			`v1.${expiry}.${nonce}.bad`,
			`${token}.extra`,
			changedNonce,
			changedSignature
		]) {
			expect(authCrypto.verifySession(invalid, 1_700_000_000_000)).toBe(false);
		}
	});

	it('invalidates sessions when the password hash or signing secret changes', () => {
		const token = makeAuthCrypto({ passwordHash, sessionSecret }).createSession(1_800_000_000_000);
		const otherHash = `scrypt$${salt}$${scryptSync('another-password', Buffer.from(salt, 'hex'), 32).toString('hex')}`;

		expect(
			makeAuthCrypto({ passwordHash: otherHash, sessionSecret }).verifySession(
				token,
				1_700_000_000_000
			)
		).toBe(false);
		expect(
			makeAuthCrypto({ passwordHash, sessionSecret: `${sessionSecret}!` }).verifySession(
				token,
				1_700_000_000_000
			)
		).toBe(false);
	});

	it('requires a safe integer expiry when creating a session', () => {
		const authCrypto = makeAuthCrypto({ passwordHash, sessionSecret });

		expect(() => authCrypto.createSession(Number.MAX_SAFE_INTEGER + 1)).toThrow(RangeError);
	});

	it('hashes a configured password stably per secret so sessions survive restarts', async () => {
		const hash = hashPassword(password, sessionSecret);
		expect(hash).toMatch(/^scrypt\$[\da-f]{32}\$[\da-f]{64}$/);
		expect(hashPassword(password, sessionSecret)).toBe(hash);
		expect(hashPassword(password, `${sessionSecret}!`)).not.toBe(hash);
		const authCrypto = makeAuthCrypto({ passwordHash: hash, sessionSecret });
		expect(await authCrypto.verifyPassword(password)).toBe(true);
		expect(await authCrypto.verifyPassword('wrong-password')).toBe(false);
	});
});
