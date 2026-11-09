import { strFromU8, strToU8, Unzip, UnzipInflate, zipSync, type Zippable } from 'fflate';
import { ARCHIVE_JSON } from '../../domain/archive';
import { err, ok } from '../../domain/result';
import type { ArchiveCodec } from '../../services/deps';
import { read16, read32, readSafe64, resolveZipFields, zipHeadersAgree } from './zipFields';

export const MAX_UNPACKED_BYTES = 1024 * 1024 * 1024;

const INPUT_CHUNK_BYTES = 1024;
const END_OF_CENTRAL_DIRECTORY = 0x06054b50;
const END_RECORD_BYTES = 22;
const CENTRAL_DIRECTORY_FILE = 0x02014b50;
const ZIP64_END_RECORD = 0x06064b50;
const ZIP64_LOCATOR = 0x07064b50;

const directoryInfo = (bytes: Uint8Array): Set<string> | null => {
	const firstOffset = Math.max(0, bytes.length - END_RECORD_BYTES - 0x10000);
	for (let offset = bytes.length - END_RECORD_BYTES; offset >= firstOffset; offset -= 1) {
		if (read32(bytes, offset) !== END_OF_CENTRAL_DIRECTORY) continue;
		const commentLength = read16(bytes, offset + 20);
		if (offset + END_RECORD_BYTES + commentLength > bytes.length) continue;
		if (read16(bytes, offset + 4) !== 0 || read16(bytes, offset + 6) !== 0) return null;
		let count = read16(bytes, offset + 10);
		let size = read32(bytes, offset + 12);
		let directoryOffset = read32(bytes, offset + 16);
		let directoryEnd = offset;
		if (count === 0xffff || size === 0xffffffff || directoryOffset === 0xffffffff) {
			const locator = offset - 20;
			if (locator < 0 || read32(bytes, locator) !== ZIP64_LOCATOR) return null;
			const zip64Offset = readSafe64(bytes, locator + 8);
			if (zip64Offset === null || read32(bytes, zip64Offset) !== ZIP64_END_RECORD) return null;
			const zip64Length = readSafe64(bytes, zip64Offset + 4);
			const zip64Count = readSafe64(bytes, zip64Offset + 32);
			const zip64Size = readSafe64(bytes, zip64Offset + 40);
			const zip64DirectoryOffset = readSafe64(bytes, zip64Offset + 48);
			if (
				zip64Length === null ||
				zip64Length < 44 ||
				zip64Count === null ||
				zip64Size === null ||
				zip64DirectoryOffset === null ||
				zip64Offset + 12 + zip64Length !== locator ||
				read32(bytes, zip64Offset + 16) !== 0 ||
				read32(bytes, zip64Offset + 20) !== 0
			)
				return null;
			count = zip64Count;
			size = zip64Size;
			directoryOffset = zip64DirectoryOffset;
			directoryEnd = zip64Offset;
		} else if (read16(bytes, offset + 8) !== count) {
			return null;
		}
		if (directoryOffset + size !== directoryEnd || directoryOffset > bytes.length) return null;
		const names = new Set<string>();
		const localOffsets = new Set<number>();
		let cursor = directoryOffset;
		for (let index = 0; index < count; index += 1) {
			if (cursor + 46 > directoryEnd || read32(bytes, cursor) !== CENTRAL_DIRECTORY_FILE)
				return null;
			const nameLength = read16(bytes, cursor + 28);
			const recordLength =
				46 + nameLength + read16(bytes, cursor + 30) + read16(bytes, cursor + 32);
			if (cursor + recordLength > directoryEnd) return null;
			const centralFields = resolveZipFields(
				bytes,
				{ offset: cursor + 46 + nameLength, length: read16(bytes, cursor + 30) },
				[read32(bytes, cursor + 24), read32(bytes, cursor + 20), read32(bytes, cursor + 42)]
			);
			if (!centralFields) return null;
			const localOffset = centralFields[2];
			if (localOffsets.has(localOffset)) return null;
			localOffsets.add(localOffset);
			if (localOffset + 30 > directoryOffset || read32(bytes, localOffset) !== 0x04034b50)
				return null;
			if (!zipHeadersAgree(bytes, localOffset, cursor)) return null;
			const name = strFromU8(
				bytes.subarray(cursor + 46, cursor + 46 + nameLength),
				!(read16(bytes, cursor + 8) & 2048)
			);
			if (names.has(name)) return null;
			names.add(name);
			const localNameLength = read16(bytes, localOffset + 26);
			const localExtraLength = read16(bytes, localOffset + 28);
			if (localNameLength !== nameLength) return null;
			for (let nameIndex = 0; nameIndex < nameLength; nameIndex += 1) {
				if (bytes[localOffset + 30 + nameIndex] !== bytes[cursor + 46 + nameIndex]) return null;
			}
			if (localOffset + 30 + localNameLength + localExtraLength > directoryOffset) return null;
			const localFields = resolveZipFields(
				bytes,
				{ offset: localOffset + 30 + localNameLength, length: localExtraLength },
				[read32(bytes, localOffset + 22), read32(bytes, localOffset + 18)]
			);
			if (!localFields) return null;
			if (
				(read16(bytes, localOffset + 6) & 8) === 0 &&
				(localFields[0] !== centralFields[0] || localFields[1] !== centralFields[1])
			)
				return null;
			cursor += recordLength;
		}
		if (cursor !== directoryEnd) return null;
		return names;
	}
	return null;
};

type UnzipResult = { entries: Record<string, Uint8Array> } | { tooLarge: true } | null;

const unzip = (bytes: Uint8Array, maxBytes: number): UnzipResult => {
	const directory = directoryInfo(bytes);
	if (!directory) return null;
	const chunks = new Map<string, Uint8Array[]>();

	let totalBytes = 0;
	let tooLarge = false;
	let invalid = false;
	const stream = new Unzip((file) => {
		if (!directory.delete(file.name)) {
			invalid = true;
			return;
		}
		if (file.originalSize !== undefined && totalBytes + file.originalSize > maxBytes) {
			tooLarge = true;
			return;
		}
		const parts: Uint8Array[] = [];
		chunks.set(file.name, parts);
		file.ondata = (error, data) => {
			if (error) {
				invalid = true;
				return;
			}
			if (totalBytes + data.length > maxBytes) {
				tooLarge = true;
				return;
			}
			totalBytes += data.length;
			parts.push(data);
		};
		file.start();
	});
	stream.register(UnzipInflate);
	try {
		for (
			let offset = 0;
			offset < bytes.length && !tooLarge && !invalid;
			offset += INPUT_CHUNK_BYTES
		) {
			const end = Math.min(offset + INPUT_CHUNK_BYTES, bytes.length);
			stream.push(bytes.subarray(offset, end), end === bytes.length);
		}
	} catch {
		invalid = true;
	}
	if (invalid) return null;
	if (tooLarge) return { tooLarge: true };
	if (directory.size !== 0) return null;
	const entries: Record<string, Uint8Array> = {};
	for (const [name, parts] of chunks) {
		const size = parts.reduce((sum, part) => sum + part.length, 0);
		const data = new Uint8Array(size);
		let offset = 0;
		for (const part of parts) {
			data.set(part, offset);
			offset += part.length;
		}
		entries[name] = data;
	}
	return { entries };
};

/** Zip archives via fflate. `maxUnpackedBytes` guards against zip bombs. */
export const makeZipCodec = (maxUnpackedBytes = MAX_UNPACKED_BYTES): ArchiveCodec => ({
	pack: ({ json, files }) => {
		const entries: Zippable = { [ARCHIVE_JSON]: strToU8(json) };
		for (const [path, data] of files) entries[path] = data;
		return zipSync(entries);
	},
	unpack: (bytes) => {
		const result = unzip(bytes, maxUnpackedBytes);
		if (!result) return err('The file is not a valid .zip archive. Choose a timeline export.');
		if ('tooLarge' in result) return err('The archive is too large to import.');
		const entries = result.entries;
		const json = entries[ARCHIVE_JSON];
		if (!json) return err('The archive has no timeline.json. Choose a timeline export.');
		const files = new Map(Object.entries(entries).filter(([path]) => path !== ARCHIVE_JSON));
		return ok({ json: strFromU8(json), files });
	}
});
