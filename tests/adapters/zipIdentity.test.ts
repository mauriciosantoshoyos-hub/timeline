import { expect, it } from 'vitest';
import { strToU8, zipSync } from 'fflate';
import { makeZipCodec } from '../../src/lib/adapters/export/zip';

const twoEntries = () => {
	const archive = zipSync({
		'timeline.json': strToU8('{}'),
		'hidden-entry!': strToU8('{}')
	});
	const view = new DataView(archive.buffer);
	const first = view.getUint32(archive.length - 22 + 16, true);
	const recordLength =
		46 +
		view.getUint16(first + 28, true) +
		view.getUint16(first + 30, true) +
		view.getUint16(first + 32, true);
	return { archive, view, first, second: first + recordLength };
};

it('rejects duplicate directory references instead of importing an unlisted physical entry', () => {
	const { archive, first, second } = twoEntries();
	archive.copyWithin(second, first, second);
	expect(makeZipCodec(1024).unpack(archive)).toEqual({
		ok: false,
		error: 'The file is not a valid .zip archive. Choose a timeline export.'
	});
});

it('rejects different local entries that reuse the same archive name', () => {
	const { archive, view, second } = twoEntries();
	const local = view.getUint32(second + 42, true);
	const name = strToU8('timeline.json');
	archive.set(name, local + 30);
	archive.set(name, second + 46);
	expect(makeZipCodec(1024).unpack(archive).ok).toBe(false);
});

it('matches UTF-8 directory names to their streamed entries', () => {
	const archive = zipSync({ 'timeline.json': strToU8('{}'), 'café.txt': Uint8Array.of(1) });
	expect(makeZipCodec(1024).unpack(archive)).toEqual({
		ok: true,
		value: { json: '{}', files: new Map([['café.txt', Uint8Array.of(1)]]) }
	});
});
