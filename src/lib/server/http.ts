import { json } from '@sveltejs/kit';
import type { AppResult } from '../services/errors';

const STATUS = { invalid: 400, not_found: 404 } as const;

/** Turns a service result into a JSON response. */
export const respond = <T>(result: AppResult<T>, okStatus = 200): Response =>
	result.ok
		? json(result.value, { status: okStatus })
		: json({ error: result.error.message }, { status: STATUS[result.error.kind] });

export const readJson = async (request: Request): Promise<unknown> => {
	try {
		return await request.json();
	} catch {
		return null;
	}
};

export const download = (bytes: Uint8Array, fileName: string, type: string): Response =>
	new Response(bytes.slice().buffer, {
		headers: {
			'content-type': type,
			'content-disposition': `attachment; filename="${fileName}"`
		}
	});

/** Responds with a downloadable file, or the error as JSON. */
export const respondFile = (
	result: AppResult<{ fileName: string; bytes: Uint8Array }>,
	type: string
): Response => (result.ok ? download(result.value.bytes, result.value.fileName, type) : respond(result));
