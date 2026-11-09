import { describe, expect, it } from 'vitest';
import { strToU8, Zip, ZipDeflate, zipSync } from 'fflate';
import { makeZipCodec } from '../../src/lib/adapters/export/zip';

const read16 = (bytes: Uint8Array, offset: number): number =>
	bytes[offset] | (bytes[offset + 1] << 8);
const read32 = (bytes: Uint8Array, offset: number): number =>
	(bytes[offset] |
		(bytes[offset + 1] << 8) |
		(bytes[offset + 2] << 16) |
		(bytes[offset + 3] << 24)) >>>
	0;
const write32 = (bytes: Uint8Array, offset: number, value: number): void => {
	bytes[offset] = value & 255;
	bytes[offset + 1] = (value >>> 8) & 255;
	bytes[offset + 2] = (value >>> 16) & 255;
	bytes[offset + 3] = (value >>> 24) & 255;
};

const entryOffsets = (bytes: Uint8Array, name: string): { local: number; central: number } => {
	const result = bytes.slice();
	const nameBytes = strToU8(name);
	let localOffset = -1;
	for (let offset = 0; offset < result.length - 4; offset += 1) {
		if (
			read32(result, offset) === 0x04034b50 &&
			result
				.subarray(offset + 30, offset + 30 + nameBytes.length)
				.every((byte, index) => byte === nameBytes[index])
		) {
			localOffset = offset;
			break;
		}
	}
	if (localOffset < 0) throw new Error(`Missing local entry ${name}`);
	for (let offset = 0; offset < result.length - 4; offset += 1) {
		if (read32(result, offset) !== 0x02014b50) continue;
		const nameLength = read16(result, offset + 28);
		const entryName = result.subarray(offset + 46, offset + 46 + nameLength);
		if (
			entryName.length === nameBytes.length &&
			entryName.every((byte, index) => byte === nameBytes[index])
		) {
			return { local: localOffset, central: offset };
		}
	}
	throw new Error(`Missing central entry ${name}`);
};

const withDeclaredSize = (bytes: Uint8Array, name: string, size: number): Uint8Array => {
	const result = bytes.slice();
	const offsets = entryOffsets(result, name);
	write32(result, offsets.local + 22, size);
	write32(result, offsets.central + 24, size);
	return result;
};

const corruptEntryAndDeclareSize = (
	bytes: Uint8Array,
	name: string,
	declaredSize: number
): Uint8Array => {
	const result = withDeclaredSize(bytes, name, declaredSize);
	const localOffset = entryOffsets(result, name).local;
	const localNameLength = read16(result, localOffset + 26);
	const localExtraLength = read16(result, localOffset + 28);
	result[localOffset + 30 + localNameLength + localExtraLength] = 255;
	return result;
};

const withTruncatedCompressedEntry = (bytes: Uint8Array, name: string): Uint8Array => {
	const result = bytes.slice();
	const localOffset = entryOffsets(result, name).local;
	write32(result, localOffset + 18, 0xfffffff0);
	return result;
};

const streamedZip = (files: [string, string][]): Uint8Array => {
	const chunks: Uint8Array[] = [];
	const zip = new Zip((error, data) => {
		if (error) throw error;
		chunks.push(data);
	});
	for (const [name, text] of files) {
		const file = new ZipDeflate(name);
		zip.add(file);
		file.push(strToU8(text), true);
	}
	zip.end();
	const size = chunks.reduce((total, chunk) => total + chunk.length, 0);
	const bytes = new Uint8Array(size);
	let offset = 0;
	for (const chunk of chunks) {
		bytes.set(chunk, offset);
		offset += chunk.length;
	}
	return bytes;
};

const withArchiveComment = (bytes: Uint8Array, comment: string): Uint8Array => {
	const commentBytes = strToU8(comment);
	const result = new Uint8Array(bytes.length + commentBytes.length);
	result.set(bytes);
	write32(result, bytes.length - 2, commentBytes.length);
	result.set(commentBytes, bytes.length);
	return result;
};

const zipCodec = makeZipCodec();

describe('zip decompression limits', () => {
	it('rejects a declared oversized entry before decoding its corrupt contents', () => {
		const archive = zipSync({
			'timeline.json': strToU8('{}'),
			'files/large.bin': strToU8('valid compressed content')
		});
		const corrupt = corruptEntryAndDeclareSize(archive, 'files/large.bin', 100);
		expect(makeZipCodec(50).unpack(corrupt)).toEqual({
			ok: false,
			error: 'The archive is too large to import.'
		});
	});

	it('checks actual expanded bytes when the ZIP declares a smaller size', () => {
		const payload = Uint8Array.from({ length: 4096 }, (_, index) => (index * 73 + 19) & 255);
		const archive = zipSync({ 'timeline.json': strToU8('{}'), 'files/payload': payload });
		const forged = withDeclaredSize(archive, 'files/payload', 1);
		expect(makeZipCodec(100).unpack(forged)).toEqual({
			ok: false,
			error: 'The archive is too large to import.'
		});
	});

	it('stops reading later entries after actual expansion exceeds the limit', () => {
		let state = 0x12345678;
		const payload = Uint8Array.from({ length: 16_384 }, () => {
			state ^= state << 13;
			state ^= state >>> 17;
			state ^= state << 5;
			return state >>> 24;
		});
		const archive = zipSync({
			'timeline.json': strToU8('{}'),
			'files/payload': payload,
			'files/padding': payload.subarray(0, 4096),
			'z-corrupt': strToU8('later invalid data')
		});
		expect(read32(archive, entryOffsets(archive, 'files/payload').local + 18)).toBeGreaterThan(
			1024
		);
		const corruptLater = corruptEntryAndDeclareSize(archive, 'z-corrupt', 1);
		const forged = withDeclaredSize(corruptLater, 'files/payload', 1);
		expect(makeZipCodec(100).unpack(forged)).toEqual({
			ok: false,
			error: 'The archive is too large to import.'
		});
	});

	it('applies the limit cumulatively across entries and accepts an exact fit', () => {
		const archive = zipSync({ 'timeline.json': strToU8('{}'), 'files/a': strToU8('x') });
		expect(makeZipCodec(2).unpack(archive)).toEqual({
			ok: false,
			error: 'The archive is too large to import.'
		});
		expect(makeZipCodec(3).unpack(archive)).toEqual({
			ok: true,
			value: { json: '{}', files: new Map([['files/a', strToU8('x')]]) }
		});
	});

	it('rejects malformed compressed data within the size limit', () => {
		const archive = zipSync({ 'timeline.json': strToU8('{}'), 'files/bad': strToU8('content') });
		const corrupt = corruptEntryAndDeclareSize(archive, 'files/bad', 1);
		expect(makeZipCodec(100).unpack(corrupt)).toEqual({
			ok: false,
			error: 'The file is not a valid .zip archive. Choose a timeline export.'
		});
	});

	it('rejects entries whose compressed data is truncated', () => {
		const archive = zipSync({ 'timeline.json': strToU8('{}') });
		const truncated = withTruncatedCompressedEntry(archive, 'timeline.json');
		expect(zipCodec.unpack(truncated)).toEqual({
			ok: false,
			error: 'The file is not a valid .zip archive. Choose a timeline export.'
		});
	});

	it('counts output from streamed entries whose size is unknown up front', () => {
		const archive = streamedZip([
			['timeline.json', '{}'],
			['files/a', 'xyz']
		]);
		expect(makeZipCodec(4).unpack(archive)).toEqual({
			ok: false,
			error: 'The archive is too large to import.'
		});
	});

	it('accepts a valid archive comment', () => {
		const archive = withArchiveComment(zipSync({ 'timeline.json': strToU8('{}') }), 'note');
		expect(zipCodec.unpack(archive)).toEqual({ ok: true, value: { json: '{}', files: new Map() } });
	});

	it('accepts trailing bytes consistently with fflate unzipSync', () => {
		const archive = zipSync({ 'timeline.json': strToU8('{}') });
		const withTrailingBytes = new Uint8Array(archive.length + 3);
		withTrailingBytes.set(archive);
		withTrailingBytes.set([1, 2, 3], archive.length);
		expect(zipCodec.unpack(withTrailingBytes)).toEqual({
			ok: true,
			value: { json: '{}', files: new Map() }
		});
	});

	it('returns the existing missing-timeline error for a valid empty archive', () => {
		expect(zipCodec.unpack(zipSync({}))).toEqual({
			ok: false,
			error: 'The archive has no timeline.json. Choose a timeline export.'
		});
	});

	it.each([
		['empty', new Uint8Array()],
		['truncated', zipSync({ 'timeline.json': strToU8('{}') }).slice(0, -8)],
		['malformed', new Uint8Array([0x50, 0x4b, 0x03, 0x04])]
	])('keeps rejecting %s archives', (_label, bytes) => {
		expect(zipCodec.unpack(bytes)).toEqual({
			ok: false,
			error: 'The file is not a valid .zip archive. Choose a timeline export.'
		});
	});
});
