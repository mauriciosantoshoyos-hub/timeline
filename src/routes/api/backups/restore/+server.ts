import { getApp } from '#lib/server/main.ts';
import { readJson, respond } from '#lib/server/http.ts';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request }) => {
	const body = (await readJson(request)) as { fileName?: unknown } | null;
	const fileName = typeof body?.fileName === 'string' ? body.fileName : '';
	return respond(await (await getApp()).backups.restore(fileName), 201);
};
