import { expect, it } from 'vitest';
import { strToU8, unzipSync, zipSync } from 'fflate';
import { makeZipCodec } from '../../src/lib/adapters/export/zip';

const put16 = (bytes: Uint8Array, offset: number, value: number): void => {
	new DataView(bytes.buffer).setUint16(offset, value, true);
};
const put32 = (bytes: Uint8Array, offset: number, value: number): void => {
	new DataView(bytes.buffer).setUint32(offset, value, true);
};
const put64 = (bytes: Uint8Array, offset: number, value: bigint): void => {
	new DataView(bytes.buffer).setBigUint64(offset, value, true);
};
const concat = (...parts: Uint8Array[]): Uint8Array => {
	const result = new Uint8Array(parts.reduce((size, part) => size + part.length, 0));
	let offset = 0;
	for (const part of parts) {
		result.set(part, offset);
		offset += part.length;
	}
	return result;
};

const withZip64EntrySizes = (archive: Uint8Array): Uint8Array => {
	const end = archive.length - 22;
	const oldCentral = new DataView(archive.buffer).getUint32(end + 16, true);
	const localNameLength = new DataView(archive.buffer).getUint16(26, true);
	const localExtraLength = new DataView(archive.buffer).getUint16(28, true);
	const centralNameLength = new DataView(archive.buffer).getUint16(oldCentral + 28, true);
	const centralExtraLength = new DataView(archive.buffer).getUint16(oldCentral + 30, true);
	const zip64Extra = new Uint8Array(12);
	put16(zip64Extra, 0, 1);
	put16(zip64Extra, 2, 8);
	put64(zip64Extra, 4, 2n);

	const localExtraAt = 30 + localNameLength;
	const localEnd = localExtraAt + localExtraLength;
	const local = concat(
		archive.subarray(0, localExtraAt),
		zip64Extra,
		archive.subarray(localExtraAt, localEnd)
	);
	put16(local, 28, localExtraLength + zip64Extra.length);
	put32(local, 22, 0xffffffff);

	const oldCentralEnd = oldCentral + 46 + centralNameLength + centralExtraLength;
	const centralAt = oldCentral + zip64Extra.length;
	const central = concat(
		local,
		archive.subarray(localEnd, oldCentral),
		archive.subarray(oldCentral, oldCentral + 46 + centralNameLength),
		zip64Extra,
		archive.subarray(oldCentral + 46 + centralNameLength, oldCentralEnd),
		archive.subarray(end)
	);
	put16(central, centralAt + 30, centralExtraLength + zip64Extra.length);
	put32(central, centralAt + 24, 0xffffffff);
	const newEnd = central.length - 22;
	put32(
		central,
		newEnd + 12,
		new DataView(archive.buffer).getUint32(end + 12, true) + zip64Extra.length
	);
	put32(central, newEnd + 16, centralAt);
	return central;
};

it('decodes valid ZIP64 size extras in both local and central entry headers', () => {
	const archive = zipSync({ 'timeline.json': strToU8('{}') });
	const zip64Archive = withZip64EntrySizes(archive);
	expect(unzipSync(zip64Archive)['timeline.json']).toEqual(strToU8('{}'));
	expect(makeZipCodec(10).unpack(zip64Archive)).toMatchObject({
		ok: true,
		value: { json: '{}' }
	});
});
