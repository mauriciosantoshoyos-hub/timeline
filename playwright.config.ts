import { defineConfig } from '@playwright/test';
import { scryptSync } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const scratch = tmpdir();
process.env.TIMELINE_E2E_DATA_DIR ||= mkdtempSync(join(scratch, 'timeline-e2e-'));
const data = process.env.TIMELINE_E2E_DATA_DIR;
const salt = Buffer.alloc(16, 1);
const digest = scryptSync('test-fixture-password-only', salt, 32).toString('hex');
const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;

export default defineConfig({
	testDir: './tests/e2e',
	fullyParallel: false,
	workers: 1,
	retries: 0,
	reporter: 'list',
	globalTeardown: './tests/e2e/cleanup.ts',
	use: {
		baseURL: 'http://127.0.0.1:4178',
		trace: 'retain-on-failure',
		launchOptions: { executablePath, args: ['--no-sandbox'] }
	},
	webServer: {
		command: 'node node_modules/vite/bin/vite.js build && node server.js',
		url: 'http://127.0.0.1:4178/login',
		reuseExistingServer: false,
		timeout: 120_000,
		env: {
			NODE_ENV: 'production',
			HOST: '127.0.0.1',
			PORT: '4178',
			ORIGIN: 'http://127.0.0.1:4178',
			AUTH_MODE: 'required',
			AUTH_PASSWORD_HASH: `scrypt$${salt.toString('hex')}$${digest}`,
			AUTH_SESSION_SECRET: 'e2e-fixture-signing-secret-not-for-deployment',
			AUTH_COOKIE_SECURE: 'false',
			DATABASE_URL: `file:${join(data, 'timeline.db')}`,
			UPLOADS_DIR: join(data, 'uploads'),
			BACKUP_DIR: join(data, 'backups')
		}
	}
});
