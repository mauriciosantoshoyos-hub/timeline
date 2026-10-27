const TYPES: Record<string, string> = {
	png: 'image/png',
	jpg: 'image/jpeg',
	jpeg: 'image/jpeg',
	gif: 'image/gif',
	webp: 'image/webp',
	avif: 'image/avif',
	pdf: 'application/pdf',
	txt: 'text/plain; charset=utf-8',
	md: 'text/plain; charset=utf-8',
	csv: 'text/plain; charset=utf-8',
	json: 'application/json'
};

/** Content type by extension. Unknown types download instead of rendering (SVG and HTML included). */
export const contentType = (name: string): string =>
	TYPES[name.split('.').pop()?.toLowerCase() ?? ''] ?? 'application/octet-stream';
