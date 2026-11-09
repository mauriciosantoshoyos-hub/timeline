import { randomBytes, scrypt } from 'node:crypto';
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { promisify } from 'node:util';

const derive = promisify(scrypt);
const MIN_LENGTH = 12;
const MAX_BYTES = 1024;

const readStdin = async () => {
	const chunks = [];
	for await (const chunk of process.stdin) {
		chunks.push(chunk);
		if (chunks.reduce((size, value) => size + value.length, 0) > MAX_BYTES + 2)
			throw new Error('Password must be at most 1024 bytes.');
	}
	return Buffer.concat(chunks)
		.toString('utf8')
		.replace(/\r?\n$/, '');
};

const readInteractive = async () => {
	if (!process.stdin.isTTY)
		throw new Error('Use --stdin explicitly for piped input; do not pass passwords as arguments.');
	const hidden = new Writable({
		write(_chunk, _encoding, callback) {
			callback();
		}
	});
	const reader = createInterface({ input: process.stdin, output: hidden, terminal: true });
	try {
		process.stderr.write('Password (at least 12 characters): ');
		const password = await reader.question('');
		process.stderr.write('\nConfirm password: ');
		const confirmation = await reader.question('');
		process.stderr.write('\n');
		if (password !== confirmation) throw new Error('Passwords do not match. Try again.');
		return password;
	} finally {
		reader.close();
	}
};

try {
	const args = process.argv.slice(2);
	if (args.length > 1 || (args.length === 1 && args[0] !== '--stdin'))
		throw new Error('Usage: node scripts/auth-password.mjs [--stdin]');
	const password = await (args[0] === '--stdin' ? readStdin() : readInteractive());
	if (
		password.length < MIN_LENGTH ||
		Buffer.byteLength(password) > MAX_BYTES ||
		/[\r\n]/.test(password)
	)
		throw new Error('Password must be 12 or more characters, at most 1024 bytes, and one line.');
	const salt = randomBytes(16);
	const digest = await derive(password, salt, 32);
	process.stdout.write(`scrypt$${salt.toString('hex')}$${digest.toString('hex')}\n`);
} catch (error) {
	console.error(error.message);
	process.exitCode = 1;
}
