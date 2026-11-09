import { expect, test } from '@playwright/test';
import { spawn, type ChildProcess } from 'node:child_process';
import { scryptSync } from 'node:crypto';
import { once } from 'node:events';
import { existsSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root = process.cwd();
const password = 'test-fixture-password-only';
const salt = Buffer.alloc(16, 1);
const hash = `scrypt$${salt.toString('hex')}$${scryptSync(password, salt, 32).toString('hex')}`;

const freePort = async (): Promise<number> => {
	const socket = createServer();
	socket.listen(0, '127.0.0.1');
	await once(socket, 'listening');
	const address = socket.address();
	if (!address || typeof address === 'string') throw new Error('No test port assigned.');
	await new Promise<void>((resolve, reject) =>
		socket.close((error) => (error ? reject(error) : resolve()))
	);
	return address.port;
};

const stop = async (server: ChildProcess) => {
	if (server.exitCode !== null || server.signalCode !== null) return;
	const exited = once(server, 'exit');
	// Fixtures can initialize the app's existing backup timer; bound teardown to
	// this test-owned process rather than waiting forever for unrelated timers.
	const forceStop = setTimeout(() => server.kill('SIGKILL'), 1000);
	server.kill('SIGTERM');
	try {
		await exited;
	} finally {
		clearTimeout(forceStop);
	}
};

type Fixture = { url: string; directory: string; logs: () => string };
const withServer = async (
	overrides: NodeJS.ProcessEnv,
	run: (fixture: Fixture) => Promise<void>
) => {
	const directory = mkdtempSync(join(tmpdir(), 'timeline-auth-runtime-'));
	const port = await freePort();
	const url = `http://127.0.0.1:${port}`;
	for (const name of ['build', 'drizzle'])
		symlinkSync(join(root, name), join(directory, name), 'dir');
	const env = {
		...process.env,
		NODE_ENV: undefined,
		HOST: '127.0.0.1',
		PORT: String(port),
		ORIGIN: url,
		AUTH_MODE: undefined,
		AUTH_PASSWORD_HASH: undefined,
		AUTH_SESSION_SECRET: undefined,
		AUTH_COOKIE_SECURE: undefined,
		DATABASE_URL: `file:${join(directory, 'data/timeline.db')}`,
		UPLOADS_DIR: join(directory, 'data/uploads'),
		BACKUP_DIR: join(directory, 'data/backups'),
		...overrides
	};
	const server = spawn(process.execPath, [join(root, 'server.js')], {
		cwd: directory,
		env,
		stdio: ['ignore', 'pipe', 'pipe']
	});
	const output: string[] = [];
	server.stdout.on('data', (chunk) => output.push(String(chunk)));
	server.stderr.on('data', (chunk) => output.push(String(chunk)));
	try {
		await expect
			.poll(
				async () => {
					try {
						const response = await fetch(`${url}/login`);
						await response.arrayBuffer();
						return response.status;
					} catch {
						return 0;
					}
				},
				{ timeout: 10_000, message: 'Isolated production server must start' }
			)
			.not.toBe(0);
		await run({ url, directory, logs: () => output.join('') });
	} finally {
		await stop(server);
		rmSync(directory, { recursive: true, force: true });
	}
};

test('production fails closed without credentials before opening the database', async () => {
	await withServer({}, async ({ url, directory, logs }) => {
		for (const path of ['/', '/login', '/api/timelines', '/uploads/private.txt']) {
			const response = await fetch(`${url}${path}`, { redirect: 'manual' });
			expect(response.status, path).toBe(503);
			expect(response.headers.get('cache-control')).toBe('no-store');
			expect(await response.text()).toContain('Authentication is not configured');
		}
		expect(existsSync(join(directory, 'data'))).toBe(false);
		expect(logs()).toContain('Invalid authentication configuration');
	});
});

test('invalid credentials never appear in public errors or operator logs', async () => {
	await withServer(
		{
			AUTH_PASSWORD_HASH: 'invalid-sensitive-fixture',
			AUTH_SESSION_SECRET: 'private-sensitive-fixture'
		},
		async ({ url, logs }) => {
			const response = await fetch(`${url}/login`);
			expect(response.status).toBe(503);
			const output = (await response.text()) + logs();
			expect(output).not.toContain('invalid-sensitive-fixture');
			expect(output).not.toContain('private-sensitive-fixture');
		}
	);
});

test('production issues secure cookies and rejects cross-origin login', async () => {
	const ORIGIN = 'https://203.0.113.10';
	await withServer(
		{
			AUTH_PASSWORD_HASH: hash,
			AUTH_SESSION_SECRET: 'test-fixture-secret-not-for-deployment',
			ORIGIN
		},
		async ({ url }) => {
			const rejected = await fetch(`${url}/login`, {
				method: 'POST',
				headers: { Origin: 'https://untrusted.invalid', Accept: 'text/html' },
				body: new URLSearchParams({ password }),
				redirect: 'manual'
			});
			expect(rejected.status).toBe(403);
			const response = await fetch(`${url}/login`, {
				method: 'POST',
				headers: { Origin: ORIGIN, Accept: 'text/html' },
				body: new URLSearchParams({ password }),
				redirect: 'manual'
			});
			expect(response.status).toBe(303);
			expect(response.headers.get('location')).toBe('/');
			const cookie = response.headers.get('set-cookie');
			expect(cookie).toContain('HttpOnly');
			expect(cookie).toContain('Secure');
			expect(cookie).toContain('SameSite=Lax');
			expect(cookie).toContain('Max-Age=86400');
			expect(cookie).not.toMatch(/Domain=/i);
		}
	);
});

test('rejects insecure-cookie configuration for a public origin', async () => {
	await withServer(
		{
			AUTH_PASSWORD_HASH: hash,
			AUTH_SESSION_SECRET: 'test-fixture-secret-not-for-deployment',
			AUTH_COOKIE_SECURE: 'false',
			ORIGIN: 'http://203.0.113.10'
		},
		async ({ url }) => {
			expect((await fetch(`${url}/login`)).status).toBe(503);
		}
	);
});

test('explicitly disabled authentication preserves local-only use', async () => {
	await withServer({ AUTH_MODE: 'disabled' }, async ({ url }) => {
		expect((await fetch(url)).status).toBe(200);
		expect((await fetch(`${url}/api/timelines`)).status).toBe(200);
	});
});
