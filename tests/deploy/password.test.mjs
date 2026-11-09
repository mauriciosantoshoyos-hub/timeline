import assert from 'node:assert/strict';
import { scryptSync } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';

const command = new URL('../../scripts/auth-password.mjs', import.meta.url);
const run = (input, args = ['--stdin']) =>
	spawnSync(process.execPath, [command.pathname, ...args], { input, encoding: 'utf8' });
const password = 'test-fixture-password-only';

test('prints a salted scrypt hash compatible with the application verifier', () => {
	const result = run(`${password}\n`);
	assert.equal(result.status, 0, result.stderr);
	assert.match(result.stdout, /^scrypt\$[0-9a-f]{32}\$[0-9a-f]{64}\n$/);
	const [, salt, digest] = result.stdout.trim().split('$');
	assert.equal(scryptSync(password, Buffer.from(salt, 'hex'), 32).toString('hex'), digest);
	assert.ok(!result.stdout.includes(password));
	assert.ok(!result.stderr.includes(password));
});

test('uses a fresh salt each time', () => {
	assert.notEqual(run(password).stdout, run(password).stdout);
});

test('rejects short, oversized, empty, and multiline input without echoing it', () => {
	for (const input of ['', 'short', 'x'.repeat(1025), `${password}\nanother-line`]) {
		const result = run(input);
		assert.equal(result.status, 1);
		assert.equal(result.stdout, '');
		assert.match(result.stderr, /Password/);
		if (input) assert.ok(!result.stderr.includes(input));
	}
});

test('refuses noninteractive input without the explicit stdin flag', () => {
	const result = run(password, []);
	assert.equal(result.status, 1);
	assert.match(result.stderr, /--stdin/);
});

test('rejects unknown arguments rather than treating them as a password', () => {
	const result = run('', [password]);
	assert.equal(result.status, 1);
	assert.ok(!result.stderr.includes(password));
});
