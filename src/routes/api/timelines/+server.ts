import { getApp } from '#lib/server/main.ts';
import { readJson, respond } from '#lib/server/http.ts';
import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async () => json(await (await getApp()).timelines.list());

export const POST: RequestHandler = async ({ request }) =>
	respond(await (await getApp()).timelines.create(await readJson(request)), 201);
