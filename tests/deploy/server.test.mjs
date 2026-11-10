import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

const source = new URL('../../server.js', import.meta.url);
const STUB_SERVER = 'export const server = { prependListener() {} };';

test('the production entry point defaults NODE_ENV to production before importing the app', () => {
	const directory = mkdtempSync(join(tmpdir(), 'timeline-entry-'));
	try {
		copyFileSync(source, join(directory, 'server.js'));
		writeFileSync(join(directory, 'package.json'), '{"type":"module"}');
		mkdirSync(join(directory, 'build'));
		writeFileSync(
			join(directory, 'build/index.js'),
			`console.log(process.env.NODE_ENV || "unset"); ${STUB_SERVER}`
		);
		const result = spawnSync(process.execPath, ['server.js'], {
			cwd: directory,
			env: {},
			encoding: 'utf8'
		});
		assert.equal(result.status, 0, result.stderr);
		assert.equal(result.stdout.trim(), 'production');
	} finally {
		rmSync(directory, { recursive: true, force: true });
	}
});

test('sets the 32 MiB body default before app import and preserves environment precedence', () => {
	const directory = mkdtempSync(join(tmpdir(), 'timeline-body-limit-'));
	try {
		copyFileSync(source, join(directory, 'server.js'));
		writeFileSync(join(directory, 'package.json'), '{"type":"module"}');
		mkdirSync(join(directory, 'build'));
		writeFileSync(
			join(directory, 'build/index.js'),
			`console.log(process.env.BODY_SIZE_LIMIT); ${STUB_SERVER}`
		);
		const run = (env) =>
			spawnSync(process.execPath, ['server.js'], { cwd: directory, env, encoding: 'utf8' });
		const defaults = run({});
		assert.equal(defaults.status, 0, defaults.stderr);
		assert.equal(defaults.stdout.trim(), '32M');
		writeFileSync(join(directory, '.env'), 'BODY_SIZE_LIMIT=48M\n');
		const fromFile = run({});
		assert.equal(fromFile.status, 0, fromFile.stderr);
		assert.equal(fromFile.stdout.trim(), '48M');
		const fromShell = run({ BODY_SIZE_LIMIT: '64M' });
		assert.equal(fromShell.status, 0, fromShell.stderr);
		assert.equal(fromShell.stdout.trim(), '64M');
	} finally {
		rmSync(directory, { recursive: true, force: true });
	}
});
