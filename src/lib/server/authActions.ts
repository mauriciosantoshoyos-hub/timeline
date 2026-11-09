import { fail, redirect, type RequestEvent } from '@sveltejs/kit';
import { SESSION_LIFETIME_MS, type Authentication } from '../services/authentication';
import { SESSION_COOKIE } from './authHandle';
import { readLoginForm } from './loginBody';

type LoginEvent = Pick<RequestEvent, 'request' | 'cookies' | 'getClientAddress' | 'setHeaders'>;
type LogoutEvent = Pick<RequestEvent, 'cookies'>;
type GetAuth = () => Authentication;

export const makeLoginAction = (getAuthentication: GetAuth) => async (event: LoginEvent) => {
	const auth = getAuthentication();
	if (auth.mode === 'disabled') redirect(303, '/');
	if (auth.mode === 'unavailable') return fail(503, { error: 'Authentication is not configured.' });
	const form = await readLoginForm(event.request);
	if (form.kind === 'too-large') return fail(413, { error: 'Login request body is too large.' });
	const result = await auth.login({
		password: form.kind === 'form' ? form.password : null,
		clientAddress: event.getClientAddress()
	});
	if (!result.ok) {
		if (result.status === 429) event.setHeaders({ 'retry-after': '60' });
		return fail(result.status, { error: result.error });
	}
	event.cookies.set(SESSION_COOKIE, result.token, {
		path: '/',
		httpOnly: true,
		secure: auth.cookieSecure,
		sameSite: 'lax',
		maxAge: SESSION_LIFETIME_MS / 1000
	});
	redirect(303, '/');
};

export const makeLogoutAction =
	(getAuthentication: GetAuth) =>
	async ({ cookies }: LogoutEvent) => {
		const auth = getAuthentication();
		if (auth.mode === 'disabled') redirect(303, '/');
		if (auth.mode === 'unavailable')
			return fail(503, { error: 'Authentication is not configured.' });
		cookies.delete(SESSION_COOKIE, {
			path: '/',
			httpOnly: true,
			secure: auth.cookieSecure,
			sameSite: 'lax'
		});
		redirect(303, '/login');
	};
