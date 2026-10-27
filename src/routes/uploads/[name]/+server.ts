import { getApp } from '#lib/server/main.ts';
import { respond } from '#lib/server/http.ts';
import { contentType } from '#lib/server/mime.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ params }) => {
	const result = await (await getApp()).uploads.read(params.name);
	if (!result.ok) return respond(result);
	return new Response(result.value.slice().buffer, {
		headers: {
			'content-type': contentType(params.name),
			'x-content-type-options': 'nosniff',
			'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox"
		}
	});
};
