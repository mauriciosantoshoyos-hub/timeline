import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

const fixture = () => {
	const directory = mkdtempSync(join(tmpdir(), 'timeline-origin-'));
	copyFileSync(new URL('../../server.js', import.meta.url), join(directory, 'server.js'));
	writeFileSync(join(directory, 'package.json'), '{"type":"module"}');
	mkdirSync(join(directory, 'build'));
	writeFileSync(
		join(directory, 'build/index.js'),
		`
		import { createServer } from 'node:http';
		export const server = createServer((request, response) => {
			response.end(JSON.stringify({ protocol: request.headers[process.env.PROTOCOL_HEADER], host: request.headers[process.env.HOST_HEADER], portHeader: process.env.PORT_HEADER }));
		});
		server.listen(Number(process.env.PORT), process.env.HOST, () => console.log('ready'));
	`
	);
	return directory;
};

const freePort = async () => {
	const server = createServer().listen(0, '127.0.0.1');
	await once(server, 'listening');
	const port = server.address().port;
	await new Promise((resolve) => server.close(resolve));
	return port;
};

test('runtime ORIGIN is canonical and overrides client-supplied internal forwarding headers', async () => {
	const directory = fixture();
	const port = await freePort();
	const server = spawn(process.execPath, ['server.js'], {
		cwd: directory,
		env: {
			HOST: '127.0.0.1',
			PORT: String(port),
			ORIGIN: 'https://203.0.113.10:8443',
			PORT_HEADER: 'x-untrusted-port'
		},
		stdio: ['ignore', 'pipe', 'pipe']
	});
	try {
		await once(server.stdout, 'data');
		const response = await fetch(`http://127.0.0.1:${port}`, {
			headers: {
				'x-timeline-origin-host': 'untrusted.invalid',
				'x-timeline-origin-protocol': 'http',
				'x-untrusted-port': '1234'
			}
		});
		assert.deepEqual(await response.json(), {
			protocol: 'https',
			host: '203.0.113.10:8443',
			portHeader: ''
		});
	} finally {
		const exited = once(server, 'exit');
		server.kill('SIGTERM');
		await exited;
		rmSync(directory, { recursive: true, force: true });
	}
});

test('without ORIGIN the app sees the real connection protocol, not a client-supplied one', async () => {
	const directory = fixture();
	const port = await freePort();
	const server = spawn(process.execPath, ['server.js'], {
		cwd: directory,
		env: { HOST: '127.0.0.1', PORT: String(port) },
		stdio: ['ignore', 'pipe', 'pipe']
	});
	try {
		await once(server.stdout, 'data');
		const response = await fetch(`http://127.0.0.1:${port}`, {
			headers: { 'x-timeline-origin-protocol': 'https', 'x-forwarded-proto': 'https' }
		});
		const seen = await response.json();
		assert.equal(seen.protocol, 'http');
		assert.equal(seen.host, undefined, 'the Host header is used as sent');
	} finally {
		const exited = once(server, 'exit');
		server.kill('SIGTERM');
		await exited;
		rmSync(directory, { recursive: true, force: true });
	}
});

test('rejects invalid or non-origin ORIGIN values without printing their contents', () => {
	const directory = fixture();
	try {
		for (const ORIGIN of [
			'invalid-private-fixture',
			'ftp://127.0.0.1',
			'https://user:private-fixture@127.0.0.1',
			'https://127.0.0.1/path',
			'https://127.0.0.1?private-fixture'
		]) {
			const result = spawnSync(process.execPath, ['server.js'], {
				cwd: directory,
				env: { ORIGIN },
				encoding: 'utf8',
				timeout: 1000
			});
			assert.equal(result.status, 1);
			assert.match(result.stderr, /ORIGIN must/);
			assert.ok(!result.stderr.includes('private-fixture'));
		}
	} finally {
		rmSync(directory, { recursive: true, force: true });
	}
});
