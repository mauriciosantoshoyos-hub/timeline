import { expect, test as base, type APIRequestContext } from '@playwright/test';
import { strToU8, zipSync } from 'fflate';
import { statSync } from 'node:fs';
import { request as httpRequest } from 'node:http';
import { join } from 'node:path';
import { toArchiveDocument } from '../../src/lib/domain/archive';
import { makeEvent, makeTimeline } from '../builders';

const MIB = 1024 * 1024;
const FILE_LIMIT = 25 * MIB;
const REQUEST_LIMIT = 32 * MIB;
const ORIGIN = 'http://127.0.0.1:4178';

const test = base.extend<object, { uploads: APIRequestContext }>({
	uploads: [
		async ({ playwright }, use) => {
			const api = await playwright.request.newContext({
				baseURL: ORIGIN,
				extraHTTPHeaders: { Origin: ORIGIN }
			});
			try {
				const login = await api.post('/login', {
					headers: { Accept: 'text/html' },
					form: { password: 'test-fixture-password-only' },
					maxRedirects: 0
				});
				expect(login.status()).toBe(303);
				await use(api);
			} finally {
				await api.dispose();
			}
		},
		{ scope: 'worker' }
	]
});

const archiveOfSize = (size: number): Uint8Array => {
	const attributes = [
		{ id: 'image', type: 'image' as const, label: 'Image', value: 'upload:image.png' },
		{ id: 'document', type: 'document' as const, label: 'Document', value: 'upload:document.pdf' }
	];
	const doc = toArchiveDocument(makeTimeline({ name: `Archive body ${size}` }), [
		makeEvent({ attributes })
	]);
	const entries = (bytes: number) => ({
		'timeline.json': strToU8(JSON.stringify(doc)),
		'files/image.png': new Uint8Array(Math.floor(bytes / 2)).fill(3),
		'files/document.pdf': new Uint8Array(bytes - Math.floor(bytes / 2)).fill(7)
	});
	const overhead = zipSync(entries(0), { level: 0 }).length;
	const archive = zipSync(entries(size - overhead), { level: 0 });
	expect(archive.length).toBe(size);
	return archive;
};

const chunkedImport = async (api: APIRequestContext): Promise<number> => {
	const { cookies } = await api.storageState();
	return new Promise((resolve, reject) => {
		const request = httpRequest(
			`${ORIGIN}/api/import`,
			{
				method: 'POST',
				headers: {
					Origin: ORIGIN,
					Cookie: cookies.map(({ name, value }) => `${name}=${value}`).join('; '),
					'Transfer-Encoding': 'chunked'
				}
			},
			(response) => {
				response.resume();
				response.on('end', () => resolve(response.statusCode ?? 0));
			}
		);
		request.on('error', reject);
		request.end(Buffer.alloc(REQUEST_LIMIT + 1));
	});
};

test('accepts uploads larger than the adapter default', async ({ uploads }) => {
	const bytes = Buffer.alloc(MIB, 7);
	const upload = await uploads.post('/api/uploads?name=large-fixture.png', {
		data: bytes
	});
	expect(upload.status(), await upload.text()).toBe(201);
	const { ref } = await upload.json();
	const saved = await uploads.get(`/uploads/${ref.replace('upload:', '')}`);
	expect(saved.status()).toBe(200);
	expect(await saved.body()).toEqual(bytes);
});

test('accepts exactly 25 MiB but rejects a file one byte larger', async ({ uploads }) => {
	const accepted = await uploads.post('/api/uploads?name=boundary-fixture.pdf', {
		data: Buffer.alloc(FILE_LIMIT)
	});
	expect(accepted.status(), await accepted.text()).toBe(201);
	const rejected = await uploads.post('/api/uploads?name=oversized-fixture.pdf', {
		data: Buffer.alloc(FILE_LIMIT + 1)
	});
	expect(rejected.status()).toBe(400);
	expect((await rejected.json()).error).toContain('25 MB');
});

for (const size of [MIB, REQUEST_LIMIT]) {
	test(`imports a valid ${size / MIB} MiB archive with its referenced files`, async ({
		uploads
	}) => {
		const response = await uploads.post('/api/import', { data: Buffer.from(archiveOfSize(size)) });
		expect(response.status(), await response.text()).toBe(201);
		const {
			timeline: { id }
		} = await response.json();
		const result = await uploads.get(`/api/timelines/${id}/events`);
		const events: { attributes: { value: string }[] }[] = await result.json();
		expect(events).toHaveLength(1);
		const directory = process.env.TIMELINE_E2E_DATA_DIR;
		if (!directory) throw new Error('Test-owned data directory is missing.');
		const sizes = events[0].attributes.map(
			({ value }) => statSync(join(directory, 'uploads', value.replace('upload:', ''))).size
		);
		expect(sizes).toHaveLength(2);
		expect(sizes.every((bytes) => bytes > 0 && bytes <= FILE_LIMIT)).toBe(true);
	});
}

for (const endpoint of ['/api/import', '/api/uploads?name=too-large.bin']) {
	test(`rejects ${endpoint} with a body one byte above 32 MiB`, async ({ uploads }) => {
		const response = await uploads.post(endpoint, { data: Buffer.alloc(REQUEST_LIMIT + 1) });
		expect(response.status()).toBe(413);
	});
}

test('rejects bodies above 32 MiB without relying on Content-Length', async ({ uploads }) => {
	expect(await chunkedImport(uploads)).toBe(413);
});
