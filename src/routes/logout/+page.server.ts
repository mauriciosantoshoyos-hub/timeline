import { redirect, type Actions } from '@sveltejs/kit';
import { makeLogoutAction } from '#lib/server/authActions.ts';
import { getAuthentication } from '#lib/server/main.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals }) => {
	if (!locals.authentication.required) redirect(303, '/');
	return {};
};

export const actions = { default: makeLogoutAction(getAuthentication) } satisfies Actions;
