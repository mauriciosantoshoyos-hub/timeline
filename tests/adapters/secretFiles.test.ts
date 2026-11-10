import {
	chmodSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	statSync,
	writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { loadOrCreateSessionSecret, readTextFile } from '../../src/lib/adapters/secretFiles';

let dir: string;
beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), 'timeline-secrets-'));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('secret files', () => {
	it('creates a private random session secret once and reuses it', () => {
		const path = join(dir, 'nested', 'session-secret');
		const first = loadOrCreateSessionSecret(path);
		expect(first).toMatchObject({ ok: true, value: expect.stringMatching(/^[0-9a-f]{64}$/) });
		expect(statSync(path).mode & 0o777).toBe(0o600);
		expect(loadOrCreateSessionSecret(path)).toEqual(first);
	});

	it('rejects a stored secret that is too short', () => {
		const path = join(dir, 'session-secret');
		writeFileSync(path, 'short\n');
		expect(loadOrCreateSessionSecret(path)).toMatchObject({
			ok: false,
			error: expect.stringContaining('too short')
		});
	});

	it('explains when the data directory is not writable', () => {
		const path = join(dir, 'blocker', 'session-secret');
		writeFileSync(join(dir, 'blocker'), 'a file, not a folder');
		expect(loadOrCreateSessionSecret(path)).toMatchObject({
			ok: false,
			error: expect.stringContaining('writable')
		});
	});

	it('explains when the data directory cannot be written', () => {
		const readOnly = join(dir, 'read-only');
		mkdirSync(readOnly, { mode: 0o500 });
		const result = loadOrCreateSessionSecret(join(readOnly, 'session-secret'));
		chmodSync(readOnly, 0o700);
		// Root ignores directory permissions, so only assert the failure where they apply.
		if (process.getuid?.() !== 0)
			expect(result).toMatchObject({ ok: false, error: expect.stringContaining('writable') });
	});

	it('reports a secret file that exists but cannot be read', () => {
		const path = join(dir, 'session-secret');
		writeFileSync(path, 'x'.repeat(64));
		chmodSync(path, 0o000);
		const readable = (() => {
			try {
				readFileSync(path);
				return true;
			} catch {
				return false;
			}
		})();
		const result = loadOrCreateSessionSecret(path);
		// Root can read any file, so only assert the failure where permissions apply.
		expect(result.ok).toBe(readable);
	});

	it('reads text files and explains missing ones', () => {
		const path = join(dir, 'password');
		writeFileSync(path, 'fixture\n');
		expect(readTextFile(path)).toEqual({ ok: true, value: 'fixture\n' });
		expect(readTextFile(join(dir, 'missing'))).toMatchObject({
			ok: false,
			error: expect.stringContaining('Could not read')
		});
	});
});
