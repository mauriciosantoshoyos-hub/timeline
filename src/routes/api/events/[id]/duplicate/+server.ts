import { getApp } from '#lib/server/main.ts';
import { respond } from '#lib/server/http.ts';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ params }) =>
	respond(await (await getApp()).events.duplicate(params.id), 201);
