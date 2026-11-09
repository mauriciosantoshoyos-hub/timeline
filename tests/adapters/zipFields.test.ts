import { describe, expect, it } from 'vitest';
import {
	read16,
	read32,
	readSafe64,
	resolveZipFields,
	zipHeadersAgree
} from '../../src/lib/adapters/export/zipFields';

const put16 = (bytes: Uint8Array, offset: number, value: number): void => {
	new DataView(bytes.buffer).setUint16(offset, value, true);
};
const put32 = (bytes: Uint8Array, offset: number, value: number): void => {
	new DataView(bytes.buffer).setUint32(offset, value, true);
};
const put64 = (bytes: Uint8Array, offset: number, value: bigint): void => {
	new DataView(bytes.buffer).setBigUint64(offset, value, true);
};
const extraWithZip64 = (payload: number[]): Uint8Array => {
	const bytes = new Uint8Array(payload.length + 4);
	put16(bytes, 0, 1);
	put16(bytes, 2, payload.length);
	bytes.set(payload, 4);
	return bytes;
};

describe('ZIP field decoding', () => {
	it('reads little-endian values and distinguishes safe from unsafe 64-bit numbers', () => {
		const bytes = new Uint8Array(24);
		put16(bytes, 0, 0x1234);
		put32(bytes, 2, 0x12345678);
		put64(bytes, 6, BigInt(Number.MAX_SAFE_INTEGER));
		put64(bytes, 14, BigInt(Number.MAX_SAFE_INTEGER) + 1n);
		expect(read16(bytes, 0)).toBe(0x1234);
		expect(read32(bytes, 2)).toBe(0x12345678);
		expect(readSafe64(bytes, 6)).toBe(Number.MAX_SAFE_INTEGER);
		expect(readSafe64(bytes, 14)).toBeNull();
	});

	it('uses ZIP64 values only for sentinel fields and permits preceding extra fields', () => {
		const bytes = new Uint8Array(20);
		put16(bytes, 0, 2);
		put16(bytes, 2, 1);
		bytes[4] = 9;
		put16(bytes, 5, 1);
		put16(bytes, 7, 8);
		put64(bytes, 9, 42n);
		expect(resolveZipFields(bytes, { offset: 0, length: 17 }, [7, 0xffffffff])).toEqual([7, 42]);
		expect(resolveZipFields(bytes, { offset: 0, length: 17 }, [7])).toEqual([7]);
	});

	it.each([
		['truncated extra header', [1, 0]],
		['truncated payload', [1, 0, 8, 0, 1]],
		['missing required ZIP64 extra', [2, 0, 0, 0]],
		['short ZIP64 value', [1, 0, 4, 0, 1, 0, 0, 0]],
		['unsafe ZIP64 value', [1, 0, 8, 0, 0, 0, 0, 0, 0, 0, 0x20, 0]]
	])('rejects %s when resolving a marked value', (_name, raw) => {
		const bytes = Uint8Array.from(raw);
		expect(resolveZipFields(bytes, { offset: 0, length: bytes.length }, [0xffffffff])).toBeNull();
	});

	it('stops decoding when a required ZIP64 value is absent', () => {
		const bytes = extraWithZip64([1, 2, 3, 4, 5, 6, 7, 8]);
		expect(
			resolveZipFields(bytes, { offset: 0, length: bytes.length }, [0xffffffff, 0xffffffff])
		).toBeNull();
	});
});

describe('local and central header agreement', () => {
	it('requires matching methods and flags, except that bit 3 permits a deferred checksum', () => {
		const bytes = new Uint8Array(24);
		put16(bytes, 6, 8);
		put16(bytes, 10, 8);
		put16(bytes, 8, 8);
		put16(bytes, 12, 8);
		put32(bytes, 0 + 14, 11);
		put32(bytes, 2 + 16, 12);
		expect(zipHeadersAgree(bytes, 0, 2)).toBe(true);
		put16(bytes, 6, 0);
		expect(zipHeadersAgree(bytes, 0, 2)).toBe(false);
		put16(bytes, 6, 0);
		expect(zipHeadersAgree(bytes, 0, 2)).toBe(false);
		put16(bytes, 6, 8);
		put16(bytes, 8, 0);
		expect(zipHeadersAgree(bytes, 0, 2)).toBe(false);
		put16(bytes, 8, 8);
		put16(bytes, 6, 0);
		put16(bytes, 2 + 6, 0);
		expect(zipHeadersAgree(bytes, 0, 2)).toBe(false);
		put16(bytes, 6, 8);
		put16(bytes, 2 + 6, 8);
		expect(zipHeadersAgree(bytes, 0, 2)).toBe(true);
	});
});
