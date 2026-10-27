import { getApp } from '#lib/server/main.ts';
import { respondFile } from '#lib/server/http.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ params }) =>
	respondFile(await (await getApp()).archives.exportTimeline(params.id), 'application/zip');
