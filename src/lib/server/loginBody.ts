export const LOGIN_BODY_LIMIT = 16 * 1024;

type LoginFormResult =
	| { kind: 'form'; password: FormDataEntryValue | null }
	| { kind: 'malformed' }
	| { kind: 'too-large' };

const readBoundedBody = async (request: Request): Promise<Uint8Array[] | null> => {
	const reader = request.body?.getReader();
	if (!reader) return [];
	const chunks: Uint8Array[] = [];
	let size = 0;
	try {
		while (true) {
			const { done, value } = await reader.read();
			if (done) return chunks;
			size += value.byteLength;
			if (size > LOGIN_BODY_LIMIT) return null;
			chunks.push(value);
		}
	} finally {
		reader.releaseLock();
	}
};

export const readLoginForm = async (request: Request): Promise<LoginFormResult> => {
	let chunks: Uint8Array[] | null;
	try {
		chunks = await readBoundedBody(request);
	} catch {
		return { kind: 'malformed' };
	}
	if (chunks === null) return { kind: 'too-large' };
	try {
		const headers = new Headers(request.headers);
		headers.delete('content-length');
		const body = Buffer.concat(chunks);
		const boundedRequest = new Request(request.url, {
			method: request.method,
			headers,
			body
		});
		return { kind: 'form', password: (await boundedRequest.formData()).get('password') };
	} catch {
		return { kind: 'malformed' };
	}
};
