import { getApp } from '#lib/server/main.ts';
import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async () => json(await (await getApp()).backups.list());

/** Runs a backup pass now instead of waiting for the next interval. */
export const POST: RequestHandler = async () =>
	json({ saved: await (await getApp()).backups.runBackups() });
