import { getApp } from '#lib/server/main.ts';
import { readJson, respond } from '#lib/server/http.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ params }) =>
	respond(await (await getApp()).timelines.get(params.id));

/** Body: { name, start, end, confirm? }. Returns { status: 'confirm', ... } when events would be deleted. */
export const PUT: RequestHandler = async ({ params, request }) => {
	const body = (await readJson(request)) as { confirm?: unknown } | null;
	return respond(await (await getApp()).timelines.update(params.id, body, body?.confirm === true));
};

export const DELETE: RequestHandler = async ({ params }) =>
	respond(await (await getApp()).timelines.remove(params.id));
