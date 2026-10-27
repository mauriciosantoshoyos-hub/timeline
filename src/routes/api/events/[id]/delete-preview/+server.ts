import { getApp } from '#lib/server/main.ts';
import { respond } from '#lib/server/http.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ params }) =>
	respond(await (await getApp()).events.deletePreview(params.id));
