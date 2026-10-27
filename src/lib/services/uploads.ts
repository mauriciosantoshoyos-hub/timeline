import { toUploadRef } from '../domain/model';
import { ok } from '../domain/result';
import type { FileStore, IdGenerator, TimelineStore } from './deps';
import { invalid, notFound, type AppResult } from './errors';

export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;
const SAFE_EXTENSION = /\.([A-Za-z0-9]{1,10})$/;
const SAFE_NAME = /^[A-Za-z0-9_-]+(\.[A-Za-z0-9]{1,10})?$/;

export const isSafeUploadName = (name: string): boolean => SAFE_NAME.test(name);

/** Keeps the original extension (so browsers pick the right content type) but not the name. */
export const storedUploadName = (id: string, originalName: string): string => {
	const ext = SAFE_EXTENSION.exec(originalName);
	return ext ? `${id}.${ext[1].toLowerCase()}` : id;
};

/** Deletes uploaded files no attribute refers to any more. */
export const removeUnusedUploads = async ({
	store,
	files
}: {
	store: TimelineStore;
	files: FileStore;
}): Promise<string[]> => {
	const used = await store.usedUploads();
	const unused = (await files.list()).filter((name) => !used.has(name));
	await Promise.all(unused.map((name) => files.remove(name)));
	return unused;
};

type Deps = { files: FileStore; newId: IdGenerator };

export const makeUploadService = ({ files, newId }: Deps) => {
	const upload = async (bytes: Uint8Array, originalName: string): Promise<AppResult<string>> => {
		if (bytes.length === 0) return invalid('The file is empty. Choose another file.');
		if (bytes.length > MAX_UPLOAD_BYTES) return invalid('The file is larger than 25 MB.');
		const name = storedUploadName(newId(), originalName);
		await files.write(name, bytes);
		return ok(toUploadRef(name));
	};

	const read = async (name: string): Promise<AppResult<Uint8Array>> => {
		const bytes = isSafeUploadName(name) ? await files.read(name) : null;
		return bytes ? ok(bytes) : notFound('File');
	};

	return { upload, read };
};

export type UploadService = ReturnType<typeof makeUploadService>;
