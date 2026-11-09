import { expect, it } from 'vitest';
import { strToU8, zipSync } from 'fflate';
import { makeZipCodec } from '../../src/lib/adapters/export/zip';

it('rejects an archive whose end record remains after its central directory is removed', () => {
	const archive = zipSync({ 'timeline.json': strToU8('{}') });
	const endOffset = archive.length - 22;
	const view = new DataView(archive.buffer, archive.byteOffset, archive.byteLength);
	const centralOffset = view.getUint32(endOffset + 16, true);
	const truncated = new Uint8Array(centralOffset + 22);
	truncated.set(archive.subarray(0, centralOffset));
	truncated.set(archive.subarray(endOffset), centralOffset);

	expect(makeZipCodec(1024).unpack(truncated)).toEqual({
		ok: false,
		error: 'The file is not a valid .zip archive. Choose a timeline export.'
	});
});

it('rejects a forged empty end record appended after local entries', () => {
	const archive = zipSync({ 'timeline.json': strToU8('{}') });
	const forged = new Uint8Array(archive.length + 22);
	forged.set(archive);
	new DataView(forged.buffer).setUint32(archive.length, 0x06054b50, true);
	expect(makeZipCodec(1024).unpack(forged).ok).toBe(false);
});

it.each([
	['central directory signature', 0],
	['central directory entry count', 8],
	['central directory byte range', 12]
])('rejects a corrupt %s', (_, endField) => {
	const archive = zipSync({ 'timeline.json': strToU8('{}') });
	const endOffset = archive.length - 22;
	const view = new DataView(archive.buffer, archive.byteOffset, archive.byteLength);
	const centralOffset = view.getUint32(endOffset + 16, true);
	const corrupt = archive.slice();
	if (endField === 0) corrupt[centralOffset] ^= 0xff;
	else new DataView(corrupt.buffer).setUint16(endOffset + endField, 0, true);

	expect(makeZipCodec(1024).unpack(corrupt).ok).toBe(false);
});

it('accepts a valid archive comment and rejects inconsistent comment length', () => {
	const archive = zipSync({ 'timeline.json': strToU8('{}') });
	const comment = strToU8('normal archive comment');
	const endOffset = archive.length - 22;
	const commented = new Uint8Array(archive.length + comment.length);
	commented.set(archive.subarray(0, archive.length - 2));
	commented.set([comment.length & 0xff, comment.length >>> 8], archive.length - 2);
	commented.set(comment, archive.length);
	expect(makeZipCodec(1024).unpack(commented).ok).toBe(true);

	commented[endOffset + 20] ^= 1;
	expect(makeZipCodec(1024).unpack(commented).ok).toBe(false);
});

it('accepts a structurally valid ZIP64 end record', () => {
	const archive = zipSync({ 'timeline.json': strToU8('{}') });
	const oldEnd = archive.length - 22;
	const oldView = new DataView(archive.buffer, archive.byteOffset, archive.byteLength);
	const centralSize = oldView.getUint32(oldEnd + 12, true);
	const centralOffset = oldView.getUint32(oldEnd + 16, true);
	const zip64End = oldEnd;
	const locator = zip64End + 56;
	const end = locator + 20;
	const zip64 = new Uint8Array(archive.length + 76);
	zip64.set(archive.subarray(0, oldEnd));
	const view = new DataView(zip64.buffer);
	view.setUint32(zip64End, 0x06064b50, true);
	view.setUint32(zip64End + 4, 44, true);
	view.setUint16(zip64End + 12, 45, true);
	view.setUint16(zip64End + 14, 45, true);
	view.setBigUint64(zip64End + 24, 1n, true);
	view.setBigUint64(zip64End + 32, 1n, true);
	view.setBigUint64(zip64End + 40, BigInt(centralSize), true);
	view.setBigUint64(zip64End + 48, BigInt(centralOffset), true);
	view.setUint32(locator, 0x07064b50, true);
	view.setBigUint64(locator + 8, BigInt(zip64End), true);
	view.setUint32(locator + 16, 1, true);
	view.setUint32(end, 0x06054b50, true);
	view.setUint16(end + 8, 0xffff, true);
	view.setUint16(end + 10, 0xffff, true);
	view.setUint32(end + 12, 0xffffffff, true);
	view.setUint32(end + 16, 0xffffffff, true);
	expect(makeZipCodec(1024).unpack(zip64)).toMatchObject({ ok: true, value: { json: '{}' } });
});

it.each(['name', 'size'])(
	'rejects a central-directory %s that disagrees with the local entry',
	(field) => {
		const archive = zipSync({ 'timeline.json': strToU8('{}') });
		const view = new DataView(archive.buffer, archive.byteOffset, archive.byteLength);
		const endOffset = archive.length - 22;
		const centralOffset = view.getUint32(endOffset + 16, true);
		const corrupt = archive.slice();
		if (field === 'name') corrupt[centralOffset + 46] ^= 1;
		else new DataView(corrupt.buffer).setUint32(centralOffset + 24, 3, true);

		expect(makeZipCodec(1024).unpack(corrupt).ok).toBe(false);
	}
);

it.each([
	['uncompressed size', 24],
	['compressed size', 20],
	['local offset', 42]
])('rejects a ZIP64 %s marker without its required extra field', (_, fieldOffset) => {
	const archive = zipSync({ 'timeline.json': strToU8('{}') });
	const view = new DataView(archive.buffer, archive.byteOffset, archive.byteLength);
	const centralOffset = view.getUint32(archive.length - 22 + 16, true);
	view.setUint32(centralOffset + fieldOffset, 0xffffffff, true);
	expect(makeZipCodec(1024).unpack(archive).ok).toBe(false);
});

it.each([
	['compression method', 10],
	['flags', 8],
	['checksum', 16]
] as const)(
	'rejects a central-directory %s that disagrees with the local entry',
	(_, fieldOffset) => {
		const archive = zipSync({ 'timeline.json': strToU8('{}') });
		const view = new DataView(archive.buffer, archive.byteOffset, archive.byteLength);
		const centralOffset = view.getUint32(archive.length - 22 + 16, true);
		archive[centralOffset + fieldOffset] ^= 1;
		expect(makeZipCodec(1024).unpack(archive).ok).toBe(false);
	}
);
