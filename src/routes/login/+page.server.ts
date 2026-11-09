import { redirect, type Actions } from '@sveltejs/kit';
import { makeLoginAction } from '#lib/server/authActions.ts';
import { getAuthentication } from '#lib/server/main.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals }) => {
	if (!locals.authentication.required || locals.authentication.authenticated) redirect(303, '/');
	return {};
};

export const actions = { default: makeLoginAction(getAuthentication) } satisfies Actions;
