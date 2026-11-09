import { z } from 'zod';
import type { Env } from './config';

const requiredConfig = z.object({
	mode: z.literal('required'),
	passwordHash: z.string().regex(/^scrypt\$[0-9a-f]{32}\$[0-9a-f]{64}$/),
	sessionSecret: z.string().regex(/^\S{32,512}$/),
	cookieSecure: z.enum(['true', 'false']).default('true'),
	origin: z.url().optional()
});

export type AuthConfig =
	| { mode: 'disabled' }
	| {
			mode: 'required';
			passwordHash: string;
			sessionSecret: string;
			cookieSecure: boolean;
	  };

type ConfigResult = { ok: true; value: AuthConfig } | { ok: false; error: string };

const invalidConfig: ConfigResult = {
	ok: false,
	error:
		'Invalid authentication configuration. Set AUTH_MODE, a generated AUTH_PASSWORD_HASH, and a random AUTH_SESSION_SECRET of at least 32 characters.'
};

export const readAuthConfig = (env: Env): ConfigResult => {
	const mode = env.AUTH_MODE ?? (env.NODE_ENV === 'production' ? 'required' : 'disabled');
	if (mode === 'disabled') return { ok: true, value: { mode } };
	const parsed = requiredConfig.safeParse({
		mode,
		passwordHash: env.AUTH_PASSWORD_HASH,
		sessionSecret: env.AUTH_SESSION_SECRET,
		cookieSecure: env.AUTH_COOKIE_SECURE,
		origin: env.ORIGIN
	});
	if (!parsed.success) return invalidConfig;
	const { passwordHash, sessionSecret, cookieSecure, origin } = parsed.data;
	if (
		cookieSecure === 'false' &&
		(!origin || !['localhost', '127.0.0.1', '[::1]'].includes(new URL(origin).hostname))
	)
		return {
			ok: false,
			error: 'AUTH_COOKIE_SECURE=false requires an explicit loopback ORIGIN for local HTTP testing.'
		};
	return {
		ok: true,
		value: { mode: 'required', passwordHash, sessionSecret, cookieSecure: cookieSecure === 'true' }
	};
};
