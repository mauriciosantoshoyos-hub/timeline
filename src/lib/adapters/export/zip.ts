import { strFromU8, strToU8, unzipSync, zipSync, type Zippable } from 'fflate';
import { ARCHIVE_JSON } from '../../domain/archive';
import { err, ok } from '../../domain/result';
import type { ArchiveCodec } from '../../services/deps';

export const MAX_UNPACKED_BYTES = 1024 * 1024 * 1024;

const unzip = (bytes: Uint8Array): Record<string, Uint8Array> | null => {
	try {
		return unzipSync(bytes);
	} catch {
		return null;
	}
};

/** Zip archives via fflate. `maxUnpackedBytes` guards against zip bombs. */
export const makeZipCodec = (maxUnpackedBytes = MAX_UNPACKED_BYTES): ArchiveCodec => ({
	pack: ({ json, files }) => {
		const entries: Zippable = { [ARCHIVE_JSON]: strToU8(json) };
		for (const [path, data] of files) entries[path] = data;
		return zipSync(entries);
	},
	unpack: (bytes) => {
		const entries = unzip(bytes);
		if (!entries) return err('The file is not a valid .zip archive. Choose a timeline export.');
		const total = Object.values(entries).reduce((sum, data) => sum + data.length, 0);
		if (total > maxUnpackedBytes) return err('The archive is too large to import.');
		const json = entries[ARCHIVE_JSON];
		if (!json) return err('The archive has no timeline.json. Choose a timeline export.');
		const files = new Map(Object.entries(entries).filter(([path]) => path !== ARCHIVE_JSON));
		return ok({ json: strFromU8(json), files });
	}
});
