import { z } from 'zod';
import type { Result } from '../domain/result';
import type { Env } from './config';

const PASSWORD_HASH = /^scrypt\$[0-9a-f]{32}\$[0-9a-f]{64}$/;
const SESSION_SECRET = /^\S{32,512}$/;
const MIN_PASSWORD_LENGTH = 12;
const MAX_PASSWORD_BYTES = 1024;
const LOOPBACK_HOSTS = ['localhost', '127.0.0.1', '[::1]'];

/** `auto` marks cookies Secure exactly when the request arrived over HTTPS. */
export type CookieSecurity = boolean | 'auto';

export type AuthConfig =
	| { mode: 'disabled' }
	| {
			mode: 'required';
			passwordHash: string;
			sessionSecret: string;
			cookieSecure: CookieSecurity;
	  };

export type AuthConfigDeps = {
	readFile: (path: string) => Result<string>;
	loadSessionSecret: () => Result<string>;
	hashPassword: (password: string, sessionSecret: string) => string;
};

type ConfigResult = Result<AuthConfig>;

const fail = (error: string): ConfigResult => ({ ok: false, error });

const settings = z.object({
	mode: z.enum(['required', 'disabled']),
	cookieSecure: z.enum(['auto', 'true', 'false']).default('auto'),
	origin: z.url().optional()
});

const INVALID_SETTINGS =
	'Invalid authentication configuration. AUTH_MODE must be "required" or "disabled", AUTH_COOKIE_SECURE must be "auto", "true" or "false", and ORIGIN must be a URL.';

const NO_PASSWORD =
	'No password is configured. Set TIMELINE_PASSWORD_FILE to a file containing the password (or TIMELINE_PASSWORD), or set AUTH_MODE=disabled for local-only use.';

const passwordSources = (env: Env): number =>
	[env.AUTH_PASSWORD_HASH, env.TIMELINE_PASSWORD, env.TIMELINE_PASSWORD_FILE].filter(Boolean)
		.length;

const defaultMode = (env: Env): string =>
	env.AUTH_MODE ??
	(passwordSources(env) > 0 || env.NODE_ENV === 'production' ? 'required' : 'disabled');

const checkPassword = (password: string): Result<string> => {
	const text = password.replace(/\r?\n$/, '');
	const valid =
		text.length >= MIN_PASSWORD_LENGTH &&
		Buffer.byteLength(text) <= MAX_PASSWORD_BYTES &&
		!/[\r\n]/.test(text);
	if (valid) return { ok: true, value: text };
	return {
		ok: false,
		error: `The password must be one line of ${MIN_PASSWORD_LENGTH} or more characters and at most ${MAX_PASSWORD_BYTES} bytes.`
	};
};

const plainPassword = (env: Env, deps: AuthConfigDeps): Result<string> => {
	if (env.TIMELINE_PASSWORD) return checkPassword(env.TIMELINE_PASSWORD);
	const file = deps.readFile(env.TIMELINE_PASSWORD_FILE as string);
	return file.ok ? checkPassword(file.value) : file;
};

const sessionSecret = (env: Env, deps: AuthConfigDeps): Result<string> => {
	if (!env.AUTH_SESSION_SECRET) return deps.loadSessionSecret();
	if (SESSION_SECRET.test(env.AUTH_SESSION_SECRET))
		return { ok: true, value: env.AUTH_SESSION_SECRET };
	return {
		ok: false,
		error:
			'AUTH_SESSION_SECRET must be 32 to 512 characters without spaces. Remove it to have one generated in the data directory.'
	};
};

const passwordHash = (env: Env, secret: string, deps: AuthConfigDeps): Result<string> => {
	if (!env.AUTH_PASSWORD_HASH) {
		const password = plainPassword(env, deps);
		return password.ok ? { ok: true, value: deps.hashPassword(password.value, secret) } : password;
	}
	if (PASSWORD_HASH.test(env.AUTH_PASSWORD_HASH))
		return { ok: true, value: env.AUTH_PASSWORD_HASH };
	return {
		ok: false,
		error:
			'AUTH_PASSWORD_HASH must be the scrypt$<salt>$<digest> value printed by `pnpm auth:password`.'
	};
};

const insecureOnPublicOrigin = (cookieSecure: string, origin: string | undefined): boolean =>
	cookieSecure === 'false' && (!origin || !LOOPBACK_HOSTS.includes(new URL(origin).hostname));

const cookieSecurity = (value: 'auto' | 'true' | 'false'): CookieSecurity =>
	value === 'auto' ? 'auto' : value === 'true';

const checkSources = (env: Env, cookieSecure: string, origin?: string): string | null => {
	if (passwordSources(env) === 0) return NO_PASSWORD;
	if (passwordSources(env) > 1)
		return 'Set only one of TIMELINE_PASSWORD_FILE, TIMELINE_PASSWORD or AUTH_PASSWORD_HASH.';
	if (insecureOnPublicOrigin(cookieSecure, origin))
		return 'AUTH_COOKIE_SECURE=false requires an explicit loopback ORIGIN. Remove it to use the default "auto".';
	return null;
};

/** Reads the login settings. Errors explain the fix and never include secret values. */
export const readAuthConfig = (env: Env, deps: AuthConfigDeps): ConfigResult => {
	const parsed = settings.safeParse({
		mode: defaultMode(env),
		cookieSecure: env.AUTH_COOKIE_SECURE || undefined,
		origin: env.ORIGIN || undefined
	});
	if (!parsed.success) return fail(INVALID_SETTINGS);
	const { mode, cookieSecure, origin } = parsed.data;
	if (mode === 'disabled') return { ok: true, value: { mode } };
	const problem = checkSources(env, cookieSecure, origin);
	if (problem) return fail(problem);
	const secret = sessionSecret(env, deps);
	if (!secret.ok) return secret;
	const hash = passwordHash(env, secret.value, deps);
	if (!hash.ok) return hash;
	return {
		ok: true,
		value: {
			mode,
			passwordHash: hash.value,
			sessionSecret: secret.value,
			cookieSecure: cookieSecurity(cookieSecure)
		}
	};
};
