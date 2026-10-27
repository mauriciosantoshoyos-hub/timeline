import { getApp } from '#lib/server/main.ts';
import { respond } from '#lib/server/http.ts';
import type { RequestHandler } from './$types';

/** Body: the raw bytes of a timeline .zip archive. */
export const POST: RequestHandler = async ({ request }) =>
	respond(
		await (await getApp()).archives.importArchive(new Uint8Array(await request.arrayBuffer())),
		201
	);
