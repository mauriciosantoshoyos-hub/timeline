export const SESSION_LIFETIME_MS = 24 * 60 * 60 * 1000;
const ATTEMPT_WINDOW_MS = 60_000;
const MAX_CLIENT_ATTEMPTS = 5;
const MAX_TOTAL_ATTEMPTS = 60;
const MAX_IN_FLIGHT = 2;

export type AuthCrypto = {
	verifyPassword: (password: string) => Promise<boolean>;
	createSession: (expiresAt: number) => string;
	verifySession: (token: string, now: number) => boolean;
};

type Deps = {
	clock: { now: () => number };
	crypto: AuthCrypto;
	/** `auto` marks cookies Secure exactly when the request arrived over HTTPS. */
	cookieSecure: boolean | 'auto';
};

export type LoginResult =
	{ ok: true; token: string } | { ok: false; status: 400 | 401 | 429; error: string };

const validPassword = (value: unknown): value is string =>
	typeof value === 'string' &&
	value.length > 0 &&
	value.length <= 1024 &&
	new TextEncoder().encode(value).length <= 1024;

const makeAttemptLimiter = (now: () => number) => {
	const clients = new Map<string, number>();
	const window = { start: now(), total: 0 };
	return (client: string): boolean => {
		if (now() - window.start >= ATTEMPT_WINDOW_MS) {
			window.start = now();
			window.total = 0;
			clients.clear();
		}
		const attempts = clients.get(client) ?? 0;
		if (window.total >= MAX_TOTAL_ATTEMPTS || attempts >= MAX_CLIENT_ATTEMPTS) return false;
		window.total += 1;
		clients.set(client, attempts + 1);
		return true;
	};
};

export const makeAuthentication = ({ clock, crypto, cookieSecure }: Deps) => {
	const allowAttempt = makeAttemptLimiter(clock.now);
	const state = { inFlight: 0 };
	const login = async ({
		password,
		clientAddress
	}: {
		password: unknown;
		clientAddress: string;
	}): Promise<LoginResult> => {
		if (!validPassword(password))
			return { ok: false, status: 400, error: 'Enter a password of at most 1024 bytes.' };
		if (state.inFlight >= MAX_IN_FLIGHT || !allowAttempt(clientAddress))
			return {
				ok: false,
				status: 429,
				error: 'Too many sign-in attempts. Wait a minute and try again.'
			};
		state.inFlight += 1;
		try {
			if (!(await crypto.verifyPassword(password)))
				return { ok: false, status: 401, error: 'Incorrect password. Try again.' };
			return { ok: true, token: crypto.createSession(clock.now() + SESSION_LIFETIME_MS) };
		} finally {
			state.inFlight -= 1;
		}
	};
	return {
		mode: 'required' as const,
		cookieSecure,
		isSessionValid: (token: string) => crypto.verifySession(token, clock.now()),
		login
	};
};

export type Authentication =
	{ mode: 'disabled' } | { mode: 'unavailable' } | ReturnType<typeof makeAuthentication>;
