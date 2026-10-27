// Production entry point: `pnpm start` runs this instead of `node build` so that HOST and
// PORT can come from .env. adapter-node reads them as soon as it starts, before the app
// itself would load .env.
//
// Precedence: variables set in the shell, then .env, then the defaults below.
import { existsSync } from 'node:fs';

if (existsSync('.env')) process.loadEnvFile('.env');

const DEFAULT_HOST = '127.0.0.1';
const DEFAULT_PORT = '3000';

process.env.HOST ||= DEFAULT_HOST;
process.env.PORT ||= DEFAULT_PORT;

const port = Number(process.env.PORT);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
	console.error(`PORT must be a whole number from 1 to 65535, got "${process.env.PORT}".`);
	process.exit(1);
}

if (!existsSync('build/index.js')) {
	console.error('No build found. Run `pnpm build` first.');
	process.exit(1);
}

await import('./build/index.js');
