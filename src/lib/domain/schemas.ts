import { z } from 'zod';
import { ATTRIBUTE_TYPES, SHAPES } from './model';
import { MAX_YEAR, MIN_YEAR, validateDate, type TimelineDate } from './dates';
import { validateEventDates } from './rules';

/** Zod schemas validate data at the boundaries: API input, archive files, and DB rows. */

export const MAX_TITLE_LENGTH = 200;
export const MAX_SUMMARY_LENGTH = 500;
export const MAX_DURATION_AMOUNT = 30000 * 366;

export const dateSchema = z
	.object({
		year: z.number().int().min(MIN_YEAR).max(MAX_YEAR),
		month: z.number().int().optional(),
		day: z.number().int().optional(),
		precision: z.enum(['year', 'month', 'day'])
	})
	.transform((date, ctx): TimelineDate => {
		const result = validateDate(date);
		if (result.ok) return result.value;
		ctx.addIssue({ code: 'custom', message: result.error });
		return z.NEVER;
	});

export const durationSchema = z.object({
	amount: z.number().int().min(0).max(MAX_DURATION_AMOUNT),
	unit: z.enum(['days', 'months', 'years'])
});

const colorSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Colors must look like #rrggbb.');

export const styleSchema = z.object({
	font: z.string().min(1).max(100),
	textColor: colorSchema,
	fillColor: colorSchema,
	shape: z.enum(SHAPES)
});

export const attributeSchema = z.object({
	id: z.string().min(1),
	type: z.enum(ATTRIBUTE_TYPES),
	label: z.string().max(100),
	value: z.string().max(10000)
});

export const tagSchema = z.string().trim().min(1).max(50);

/** Event fields without the cross-field date check, for schemas that extend them. */
export const eventFieldsSchema = z.object({
	title: z.string().trim().min(1, 'Title is required.').max(MAX_TITLE_LENGTH),
	start: dateSchema,
	end: dateSchema,
	summary: z.string().max(MAX_SUMMARY_LENGTH),
	description: z.string().max(100000),
	tags: z.array(tagSchema).transform((tags) => [...new Set(tags)]),
	style: styleSchema,
	attributes: z.array(attributeSchema)
});

/** Rejects an event whose end comes before its start. */
export const withOrderedDates = <S extends z.ZodType<{ start: TimelineDate; end: TimelineDate }>>(
	schema: S
) =>
	schema.refine((event) => validateEventDates(event).ok, {
		message: 'The end date must be on or after the start date.',
		path: ['end']
	});

export const eventInputSchema = withOrderedDates(eventFieldsSchema);

export type EventInput = z.infer<typeof eventInputSchema>;

export const timelineInputSchema = z.object({
	name: z.string().trim().min(1, 'Name is required.').max(MAX_TITLE_LENGTH),
	start: dateSchema,
	end: dateSchema
});

export type TimelineInput = z.infer<typeof timelineInputSchema>;

/** Formats a Zod error as a single readable message. */
export const describeZodError = (error: z.ZodError): string =>
	error.issues
		.map((issue) =>
			issue.path.length ? `${issue.path.join('.')}: ${issue.message}` : issue.message
		)
		.join('; ');
