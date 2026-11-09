const ZIP64_EXTRA = 1;
const ZIP64_MARKER = 0xffffffff;
type ExtraRange = { offset: number; length: number };

export const read16 = (bytes: Uint8Array, offset: number): number =>
	bytes[offset] | (bytes[offset + 1] << 8);

export const read32 = (bytes: Uint8Array, offset: number): number =>
	(bytes[offset] |
		(bytes[offset + 1] << 8) |
		(bytes[offset + 2] << 16) |
		(bytes[offset + 3] << 24)) >>>
	0;

export const readSafe64 = (bytes: Uint8Array, offset: number): number | null => {
	const value = BigInt(read32(bytes, offset)) | (BigInt(read32(bytes, offset + 4)) << 32n);
	return value <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(value) : null;
};

const zip64Range = (bytes: Uint8Array, extra: ExtraRange): ExtraRange | null => {
	const end = Math.min(extra.offset + extra.length, bytes.length);
	for (let offset = extra.offset; offset + 4 <= end;) {
		const length = read16(bytes, offset + 2);
		const payload = offset + 4;
		if (payload + length > end) return null;
		if (read16(bytes, offset) === ZIP64_EXTRA) return { offset: payload, length };
		offset = payload + length;
	}
	return null;
};

const decodedFields = (
	bytes: Uint8Array,
	range: ExtraRange,
	values: readonly number[]
): number[] | null => {
	const result: number[] = [];
	let offset = range.offset;
	for (const value of values) {
		if (value !== ZIP64_MARKER) {
			result.push(value);
			continue;
		}
		if (offset + 8 > range.offset + range.length) return null;
		const decoded = readSafe64(bytes, offset);
		if (decoded === null) return null;
		result.push(decoded);
		offset += 8;
	}
	return result;
};

export const zipHeadersAgree = (bytes: Uint8Array, local: number, central: number): boolean =>
	read16(bytes, local + 6) === read16(bytes, central + 8) &&
	read16(bytes, local + 8) === read16(bytes, central + 10) &&
	((read16(bytes, local + 6) & 8) !== 0 ||
		read32(bytes, local + 14) === read32(bytes, central + 16));

export const resolveZipFields = (
	bytes: Uint8Array,
	extra: ExtraRange,
	values: readonly number[]
): readonly number[] | null => {
	if (!values.includes(ZIP64_MARKER)) return values;
	const range = zip64Range(bytes, extra);
	return range ? decodedFields(bytes, range, values) : null;
};
