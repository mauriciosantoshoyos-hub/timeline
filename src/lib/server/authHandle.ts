import type { Handle } from '@sveltejs/kit/hooks';
import type { Authentication } from '../services/authentication';

export const SESSION_COOKIE = 'timeline_session';
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

const privateResponse = (response: Response): Response => {
	const headers = new Headers(response.headers);
	headers.set('cache-control', 'no-store');
	headers.set('x-content-type-options', 'nosniff');
	headers.set('x-frame-options', 'DENY');
	headers.set('referrer-policy', 'same-origin');
	return new Response(response.body, {
		status: response.status,
		statusText: response.statusText,
		headers
	});
};

const failure = (status: number, error: string): Response =>
	privateResponse(Response.json({ error }, { status }));

const publicAsset = (path: string): boolean =>
	path.startsWith('/_app/') || path.startsWith('/fonts/') || path === '/favicon.ico';

const dataPath = (path: string): boolean =>
	path === '/api' ||
	path.startsWith('/api/') ||
	path === '/uploads' ||
	path.startsWith('/uploads/');

export const makeAuthHandle =
	(getAuthentication: () => Authentication): Handle =>
	async ({ event, resolve }) => {
		const auth = getAuthentication();
		const token = event.cookies.get(SESSION_COOKIE);
		const authenticated = auth.mode === 'required' && !!token && auth.isSessionValid(token);
		event.locals.authentication = { required: auth.mode !== 'disabled', authenticated };
		if (auth.mode === 'disabled') return resolve(event);
		if (auth.mode === 'unavailable')
			return failure(
				503,
				'Authentication is not configured. Ask the operator to check the server configuration.'
			);
		if (
			!SAFE_METHODS.has(event.request.method) &&
			event.request.headers.get('origin') !== event.url.origin
		)
			return failure(403, 'This request must come from the application origin.');
		const path = event.url.pathname;
		if (path === '/login' || publicAsset(path) || authenticated)
			return privateResponse(await resolve(event));
		if (dataPath(path)) return failure(401, 'Sign in to access this resource.');
		return privateResponse(new Response(null, { status: 303, headers: { location: '/login' } }));
	};
