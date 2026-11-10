import { randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { err, ok, type Result } from '../domain/result';

const SECRET_BYTES = 32;
const MIN_SECRET_LENGTH = 32;
const OWNER_ONLY = 0o600;

const reason = (error: unknown): string => String(error);

const alreadyExists = (error: unknown): boolean =>
	(error as NodeJS.ErrnoException).code === 'EEXIST';

/** Reads a small private text file, such as a password file. */
export const readTextFile = (path: string): Result<string> => {
	try {
		return ok(readFileSync(path, 'utf8'));
	} catch (error) {
		return err(`Could not read ${path}: ${reason(error)}. Check the path and its permissions.`);
	}
};

const readSecret = (path: string): Result<string> => {
	const text = readTextFile(path);
	if (!text.ok) return text;
	const secret = text.value.trim();
	if (secret.length >= MIN_SECRET_LENGTH) return ok(secret);
	return err(`The session secret in ${path} is too short. Delete the file to generate a new one.`);
};

const notWritable = (path: string, error: unknown): Result<string> =>
	err(
		`Could not create a session secret at ${path}: ${reason(error)}. Check that the data directory is writable.`
	);

/**
 * Returns the session signing secret stored at `path`, creating a random one on first
 * start. Keeping it in the data directory lets sessions survive restarts with no setup.
 */
export const loadOrCreateSessionSecret = (path: string): Result<string> => {
	try {
		mkdirSync(dirname(path), { recursive: true });
	} catch (error) {
		return notWritable(path, error);
	}
	try {
		const secret = randomBytes(SECRET_BYTES).toString('hex');
		writeFileSync(path, `${secret}\n`, { flag: 'wx', mode: OWNER_ONLY });
	} catch (error) {
		if (!alreadyExists(error)) return notWritable(path, error);
	}
	return readSecret(path);
};
