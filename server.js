// Production entry point: `pnpm start` runs this instead of `node build` so that HOST and
// PORT can come from .env. adapter-node reads them as soon as it starts, before the app
// itself would load .env.
//
// Precedence: variables set in the shell, then .env, then the defaults below.
import { existsSync } from 'node:fs';

if (existsSync('.env')) process.loadEnvFile('.env');

// A direct `pnpm start` must require authentication just like the container does.
process.env.NODE_ENV ||= 'production';

const DEFAULT_HOST = '127.0.0.1';
const DEFAULT_PORT = '3000';
const DEFAULT_BODY_SIZE_LIMIT = '32M';
const ORIGIN_HOST_HEADER = 'x-timeline-origin-host';
const ORIGIN_PROTOCOL_HEADER = 'x-timeline-origin-protocol';

const readOrigin = (value) => {
	if (!value) return null;
	try {
		const origin = new URL(value);
		if (
			!['http:', 'https:'].includes(origin.protocol) ||
			origin.username ||
			origin.password ||
			origin.pathname !== '/' ||
			origin.search ||
			origin.hash
		)
			throw new Error('Not an origin');
		return origin;
	} catch {
		console.error(
			'ORIGIN must be an http(s) origin without credentials, a path, query, or fragment.'
		);
		process.exit(1);
	}
};

const origin = readOrigin(process.env.ORIGIN);
// adapter-node 6 no longer reads runtime ORIGIN, and without a protocol header it
// assumes every request is HTTPS. Own these headers rather than trusting values
// supplied by clients, so cookies and both CSRF checks match the real origin.
process.env.PROTOCOL_HEADER = ORIGIN_PROTOCOL_HEADER;
process.env.PORT_HEADER = '';
if (origin) process.env.HOST_HEADER = ORIGIN_HOST_HEADER;
else delete process.env.HOST_HEADER;

process.env.HOST ||= DEFAULT_HOST;
process.env.PORT ||= DEFAULT_PORT;
process.env.BODY_SIZE_LIMIT ||= DEFAULT_BODY_SIZE_LIMIT;

const port = Number(process.env.PORT);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
	console.error(`PORT must be a whole number from 1 to 65535, got "${process.env.PORT}".`);
	process.exit(1);
}

if (!existsSync('build/index.js')) {
	console.error('No build found. Run `pnpm build` first.');
	process.exit(1);
}

const { server } = await import('./build/index.js');
server.prependListener('request', (request) => {
	if (origin) {
		request.headers[ORIGIN_HOST_HEADER] = origin.host;
		request.headers[ORIGIN_PROTOCOL_HEADER] = origin.protocol.slice(0, -1);
	} else {
		// Without ORIGIN, the app is reached directly: use this connection's protocol.
		request.headers[ORIGIN_PROTOCOL_HEADER] = request.socket.encrypted ? 'https' : 'http';
	}
});
