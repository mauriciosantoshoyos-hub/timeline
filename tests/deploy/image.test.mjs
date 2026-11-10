import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const root = new URL('../../', import.meta.url);
const read = (name) => readFileSync(new URL(name, root), 'utf8');

test('keeps private files out of both Podman and Docker build contexts', () => {
	const ignore = read('.containerignore');
	assert.equal(read('.dockerignore'), ignore);
	assert.equal(ignore.split('\n')[0], '*');
	for (const needed of ['src', 'static', 'drizzle', 'package.json', 'pnpm-lock.yaml', 'server.js'])
		assert.ok(ignore.includes(`!${needed}`), `${needed} must be included`);
	for (const privatePath of ['.env', 'data', '.git', '.tools', 'tests', 'deploy'])
		assert.ok(!ignore.includes(`!${privatePath}`), `${privatePath} must stay excluded`);
});

test('uses a multi-stage production image with only explicit runtime copies', () => {
	const file = read('Containerfile');
	assert.match(file, /pnpm@10\.34\.9/);
	assert.match(file, /pnpm install --prod --frozen-lockfile --ignore-scripts/);
	assert.match(file, /FROM .* AS runtime/);
	const runtime = file.split(/ AS runtime\n/)[1];
	assert.match(runtime, /USER node/);
	assert.match(runtime, /AUTH_MODE=required/);
	assert.match(runtime, /COPY .*drizzle/);
	assert.match(runtime, /CMD \["node", "server.js"\]/);
	assert.ok(!/^COPY\s+\.\s/m.test(file), 'never copy the entire checkout');
	assert.ok(!/AUTH_PASSWORD_HASH=|AUTH_SESSION_SECRET=/.test(file), 'no embedded credentials');
});

test('keeps all runtime data in one /data volume owned by the runtime user', () => {
	const runtime = read('Containerfile').split(/ AS runtime\n/)[1];
	assert.match(runtime, /DATA_DIR=\/data\b/);
	assert.match(runtime, /^VOLUME \/data$/m);
	assert.match(runtime, /chown node:node \/data/);
	assert.ok(!/DATABASE_URL=|UPLOADS_DIR=|BACKUP_DIR=/.test(runtime), 'paths derive from DATA_DIR');
	assert.ok(!/TIMELINE_PASSWORD/.test(runtime), 'no embedded password');
});

test('ships a portable systemd example that uses a password file and data directory', () => {
	const unit = read('deploy/timeline-simple.service');
	assert.match(unit, /^Environment=DATA_DIR=/m);
	assert.match(unit, /^Environment=PORT=/m);
	assert.match(unit, /^LoadCredential=password:/m);
	assert.match(unit, /^Environment=TIMELINE_PASSWORD_FILE=%d\/password$/m);
	assert.match(unit, /^ExecStart=.*node .*server\.js$/m);
	assert.match(unit, /^NoNewPrivileges=yes$/m);
	assert.ok(!/TIMELINE_PASSWORD=/.test(unit), 'never a plaintext password in the unit');
});

test('keeps image and nginx request limits at 32 MiB with room above the 25 MiB file limit', () => {
	assert.match(read('Containerfile'), /\bBODY_SIZE_LIMIT=32M\b/);
	assert.match(read('deploy/nginx-timeline.conf'), /client_max_body_size\s+32m\s*;/);
});
