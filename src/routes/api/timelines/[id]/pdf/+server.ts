import { getApp } from '#lib/server/main.ts';
import { readJson, respondFile } from '#lib/server/http.ts';
import type { PdfOptions } from '#lib/services/pdfExport.ts';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ params, request }) => {
	const options = ((await readJson(request)) ?? {}) as PdfOptions;
	return respondFile(await (await getApp()).pdf.exportPdf(params.id, options), 'application/pdf');
};
