import { expect, it } from 'vitest';
import { strToU8, zipSync } from 'fflate';
import { makeZipCodec } from '../../src/lib/adapters/export/zip';

const fixture = () => {
	const bytes = zipSync({ 'timeline.json': strToU8('{}') });
	const view = new DataView(bytes.buffer);
	const end = bytes.length - 22;
	return { bytes, view, end, central: view.getUint32(end + 16, true), local: 0 };
};

it.each([
	['multiple disks', 'end', 4, 1, 16],
	['a ZIP64 marker without a locator', 'end', 10, 0xffff, 16],
	['a directory entry extending beyond its directory', 'central', 30, 0xffff, 16],
	['a local offset beyond the archive', 'central', 42, 0xfffffffe, 32],
	['a missing local-header signature', 'local', 0, 0, 32],
	['different local and directory name lengths', 'local', 26, 0, 16],
	['local extra fields overlapping the directory', 'local', 28, 0xffff, 16],
	['a local ZIP64 size marker without its extra', 'local', 22, 0xffffffff, 32]
] as const)('rejects %s', (_name, base, field, value, width) => {
	const archive = fixture();
	const offset = archive[base] + field;
	if (width === 16) archive.view.setUint16(offset, value, true);
	else archive.view.setUint32(offset, value, true);
	expect(makeZipCodec(1024).unpack(archive.bytes).ok).toBe(false);
});

it('rejects directory bytes omitted from the declared entry count', () => {
	const { bytes, view, end } = fixture();
	view.setUint16(end + 8, 0, true);
	view.setUint16(end + 10, 0, true);
	expect(makeZipCodec(1024).unpack(bytes).ok).toBe(false);
});

const zip64Fixture = () => {
	const original = fixture();
	const record = original.end;
	const locator = record + 56;
	const end = locator + 20;
	const bytes = new Uint8Array(original.bytes.length + 76);
	bytes.set(original.bytes.subarray(0, original.end));
	bytes.set(original.bytes.subarray(original.end), end);
	const view = new DataView(bytes.buffer);
	view.setUint32(record, 0x06064b50, true);
	view.setBigUint64(record + 4, 44n, true);
	view.setUint16(record + 12, 45, true);
	view.setUint16(record + 14, 45, true);
	view.setBigUint64(record + 24, 1n, true);
	view.setBigUint64(record + 32, 1n, true);
	view.setBigUint64(record + 40, BigInt(original.end - original.central), true);
	view.setBigUint64(record + 48, BigInt(original.central), true);
	view.setUint32(locator, 0x07064b50, true);
	view.setBigUint64(locator + 8, BigInt(record), true);
	view.setUint32(locator + 16, 1, true);
	view.setUint16(end + 8, 0xffff, true);
	view.setUint16(end + 10, 0xffff, true);
	view.setUint32(end + 12, 0xffffffff, true);
	view.setUint32(end + 16, 0xffffffff, true);
	return { bytes, view, record, locator };
};

it.each([
	['an unsafe locator offset', 'locator', 8, 1n << 53n],
	['an incorrect end-record signature', 'record', 0, 0n],
	['an unsafe end-record length', 'record', 4, 1n << 53n],
	['a short end record', 'record', 4, 43n],
	['an unsafe entry count', 'record', 32, 1n << 53n],
	['an unsafe directory size', 'record', 40, 1n << 53n],
	['an unsafe directory offset', 'record', 48, 1n << 53n],
	['a record length inconsistent with its locator', 'record', 4, 45n],
	['a nonzero archive disk', 'record', 16, 1n],
	['a nonzero directory disk', 'record', 20, 1n]
] as const)('rejects ZIP64 metadata with %s', (_name, base, field, value) => {
	const archive = zip64Fixture();
	archive.view.setBigUint64(archive[base] + field, value, true);
	expect(makeZipCodec(1024).unpack(archive.bytes).ok).toBe(false);
});

it('rejects a stored entry claiming more compressed bytes than the archive contains', () => {
	const bytes = zipSync({ 'timeline.json': strToU8('{}') }, { level: 0 });
	const view = new DataView(bytes.buffer);
	const central = view.getUint32(bytes.length - 22 + 16, true);
	view.setUint32(18, bytes.length * 2, true);
	view.setUint32(central + 20, bytes.length * 2, true);
	expect(makeZipCodec(1024).unpack(bytes).ok).toBe(false);
});

it('rejects a streamed local entry missing from the directory', () => {
	const bytes = zipSync({ 'timeline.json': strToU8('{}'), 'unlisted.txt': strToU8('hidden') });
	const view = new DataView(bytes.buffer);
	const end = bytes.length - 22;
	const central = view.getUint32(end + 16, true);
	const firstLength =
		46 +
		view.getUint16(central + 28, true) +
		view.getUint16(central + 30, true) +
		view.getUint16(central + 32, true);
	const shortened = new Uint8Array(central + firstLength + 22);
	shortened.set(bytes.subarray(0, central + firstLength));
	shortened.set(bytes.subarray(end), central + firstLength);
	const result = new DataView(shortened.buffer);
	result.setUint16(shortened.length - 22 + 8, 1, true);
	result.setUint16(shortened.length - 22 + 10, 1, true);
	result.setUint32(shortened.length - 22 + 12, firstLength, true);
	expect(makeZipCodec(1024).unpack(shortened).ok).toBe(false);
});

it('rejects a directory reference to an embedded header that is not a physical entry', () => {
	const inner = zipSync({ 'embedded.txt': strToU8('{}') }, { level: 0 });
	const innerView = new DataView(inner.buffer);
	const innerEnd = inner.length - 22;
	const innerCentral = innerView.getUint32(innerEnd + 16, true);
	const outer = zipSync({ 'timeline.json': inner.subarray(0, innerCentral) }, { level: 0 });
	const outerView = new DataView(outer.buffer);
	const outerEnd = outer.length - 22;
	const extraRecord = inner.subarray(innerCentral, innerEnd);
	const bytes = new Uint8Array(outer.length + extraRecord.length);
	bytes.set(outer.subarray(0, outerEnd));
	bytes.set(extraRecord, outerEnd);
	bytes.set(outer.subarray(outerEnd), outerEnd + extraRecord.length);
	const view = new DataView(bytes.buffer);
	const payload = 30 + outerView.getUint16(26, true) + outerView.getUint16(28, true);
	view.setUint32(outerEnd + 42, payload, true);
	const end = bytes.length - 22;
	view.setUint16(end + 8, 2, true);
	view.setUint16(end + 10, 2, true);
	view.setUint32(end + 12, outerView.getUint32(outerEnd + 12, true) + extraRecord.length, true);
	expect(makeZipCodec(1024).unpack(bytes).ok).toBe(false);
});
