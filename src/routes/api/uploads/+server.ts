import { getApp } from '#lib/server/main.ts';
import { respond } from '#lib/server/http.ts';
import type { RequestHandler } from './$types';

/** Body: the raw file bytes. Query: ?name=<original file name>. Returns the upload reference. */
export const POST: RequestHandler = async ({ request, url }) => {
	const bytes = new Uint8Array(await request.arrayBuffer());
	const result = await (await getApp()).uploads.upload(bytes, url.searchParams.get('name') ?? '');
	return respond(result.ok ? { ...result, value: { ref: result.value } } : result, 201);
};
