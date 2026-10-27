import type { ZodType } from 'zod';
import { describeZodError } from '../domain/schemas';
import { err, ok, type Result } from '../domain/result';

export type AppErrorKind = 'invalid' | 'not_found';
export type AppError = { readonly kind: AppErrorKind; readonly message: string };
export type AppResult<T> = Result<T, AppError>;

export const invalid = (message: string): AppResult<never> => err({ kind: 'invalid', message });
export const notFound = (what: string): AppResult<never> =>
	err({
		kind: 'not_found',
		message: `${what} not found. It may have been deleted; reload the page.`
	});

/** Converts a plain Result<T, string> into an AppResult with an `invalid` error. */
export const asInvalid = <T>(result: Result<T>): AppResult<T> =>
	result.ok ? result : invalid(result.error);

export const parseWith = <T>(schema: ZodType<T>, input: unknown): AppResult<T> => {
	const parsed = schema.safeParse(input);
	return parsed.success ? ok(parsed.data) : invalid(describeZodError(parsed.error));
};
