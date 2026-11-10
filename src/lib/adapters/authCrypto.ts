import { createHmac, randomBytes, scrypt, scryptSync, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scryptAsync = promisify(scrypt);
const PASSWORD_HASH_PATTERN = /^scrypt\$([\da-f]{32})\$([\da-f]{64})$/;
const SESSION_PATTERN = /^v1\.(\d+)\.([\da-f]{32})\.([\da-f]{64})$/i;
const MAX_PASSWORD_BYTES = 1024;
const MIN_SESSION_SECRET_LENGTH = 32;
const SALT_BYTES = 16;
const DIGEST_BYTES = 32;
const SALT_LABEL = 'timeline-password-salt-v1';

/**
 * Hashes a plain-text password configured at startup. The salt comes from the session
 * secret, so the hash, and therefore existing sessions, stay the same across restarts.
 */
export const hashPassword = (password: string, sessionSecret: string): string => {
	const salt = createHmac('sha256', sessionSecret)
		.update(SALT_LABEL)
		.digest()
		.subarray(0, SALT_BYTES);
	const digest = scryptSync(password, salt, DIGEST_BYTES);
	return `scrypt$${salt.toString('hex')}$${digest.toString('hex')}`;
};

export const makeAuthCrypto = ({
	passwordHash,
	sessionSecret
}: {
	passwordHash: string;
	sessionSecret: string;
}) => {
	const hashMatch = PASSWORD_HASH_PATTERN.exec(passwordHash);
	if (!hashMatch) {
		throw new Error(
			'Invalid password hash configuration: expected a scrypt salt and digest in hexadecimal.'
		);
	}
	if (sessionSecret.length < MIN_SESSION_SECRET_LENGTH) {
		throw new Error(
			`Invalid session secret configuration: expected at least ${MIN_SESSION_SECRET_LENGTH} characters.`
		);
	}

	const salt = Buffer.from(hashMatch[1], 'hex');
	const expectedDigest = Buffer.from(hashMatch[2], 'hex');
	const signingKey = createHmac('sha256', sessionSecret).update(passwordHash).digest();

	return {
		verifyPassword: async (password: string): Promise<boolean> => {
			if (password.length === 0 || Buffer.byteLength(password, 'utf8') > MAX_PASSWORD_BYTES) {
				return false;
			}
			const actualDigest = (await scryptAsync(password, salt, 32)) as Buffer;
			return timingSafeEqual(actualDigest, expectedDigest);
		},
		createSession: (expiresAt: number): string => {
			if (!Number.isSafeInteger(expiresAt)) {
				throw new RangeError(
					'Session expiry must be a safe integer Unix timestamp in milliseconds.'
				);
			}
			const payload = `v1.${expiresAt}.${randomBytes(16).toString('hex')}`;
			const signature = createHmac('sha256', signingKey).update(payload).digest('hex');
			return `${payload}.${signature}`;
		},
		verifySession: (token: string, now: number): boolean => {
			const match = SESSION_PATTERN.exec(token);
			if (!match) return false;

			const expiresAt = Number(match[1]);
			if (!Number.isSafeInteger(expiresAt) || now >= expiresAt) return false;

			const payload = token.slice(0, token.lastIndexOf('.'));
			const expectedSignature = createHmac('sha256', signingKey).update(payload).digest();
			const actualSignature = Buffer.from(match[3], 'hex');
			return timingSafeEqual(actualSignature, expectedSignature);
		}
	};
};
