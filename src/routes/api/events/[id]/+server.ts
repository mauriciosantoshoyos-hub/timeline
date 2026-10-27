import { getApp } from '#lib/server/main.ts';
import { readJson, respond } from '#lib/server/http.ts';
import type { RequestHandler } from './$types';

export const PUT: RequestHandler = async ({ params, request }) =>
	respond(await (await getApp()).events.update(params.id, await readJson(request)));

export const DELETE: RequestHandler = async ({ params }) =>
	respond(await (await getApp()).events.remove(params.id));
