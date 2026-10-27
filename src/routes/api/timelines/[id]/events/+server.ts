import { getApp } from '#lib/server/main.ts';
import { readJson, respond } from '#lib/server/http.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ params }) =>
	respond(await (await getApp()).events.list(params.id));

export const POST: RequestHandler = async ({ params, request }) =>
	respond(await (await getApp()).events.create(params.id, await readJson(request)), 201);
