import { z } from 'zod';
import { isSafeUrl } from './compiler/html-sanitizer.util';

export const SUPPORTED_SCHEMA_VERSION = 1;
export const MAX_DESIGN_JSON_BYTES = 512 * 1024;
export const MAX_SECTIONS = 20;
export const MAX_COLUMNS_PER_SECTION = 4;
export const MAX_BLOCKS_PER_COLUMN = 30;
export const MAX_TOTAL_BLOCKS = 100;
export const MAX_CUSTOM_HTML_CHARS = 32768;

const COLOR_REGEX = /^(?:#[0-9a-fA-F]{3,8}|transparent)$/;
const SPACING_REGEX = /^(?:0|\d{1,3}px)(?:\s+(?:0|\d{1,3}px)){0,3}$/;
const FONT_FAMILY_REGEX = /^[a-zA-Z0-9\s,'"-]{1,120}$/;
const PERCENT_OR_PX_REGEX = /^(?:\d{1,3}%|\d{1,4}px)$/;

const safeColor = z.string().trim().regex(COLOR_REGEX, 'Invalid color value.');
const safeSpacing = z.string().trim().regex(SPACING_REGEX, 'Invalid spacing value.');
const safeFontFamily = z.string().trim().regex(FONT_FAMILY_REGEX, 'Invalid font family.');
const safeAlign = z.enum(['left', 'center', 'right']);

const safeLinkUrl = z
  .string()
  .trim()
  .max(2048, 'URL is too long.')
  .refine((val) => isSafeUrl(val, { allowMailto: true }), {
    message: 'Only http://, https://, and mailto: URLs are allowed.',
  });

const safeImageUrl = z
  .string()
  .trim()
  .max(2048, 'Image URL is too long.')
  .refine((val) => isSafeUrl(val, { allowMailto: false }), {
    message: 'Image URLs must use http:// or https://.',
  });

const blockId = z.string().trim().min(1).max(80);

const headingBlockSchema = z
  .object({
    id: blockId,
    type: z.literal('heading'),
    text: z.string().max(500).default('Heading'),
    level: z.enum(['h1', 'h2', 'h3']).default('h2'),
    color: safeColor.default('#0F172A'),
    fontSize: z.string().trim().regex(/^\d{1,2}px$/).default('24px'),
    fontWeight: z.enum(['400', '500', '600', '700', '800']).default('700'),
    align: safeAlign.default('left'),
    padding: safeSpacing.default('12px 24px'),
  })
  .strict();

const textBlockSchema = z
  .object({
    id: blockId,
    type: z.literal('text'),
    content: z.string().max(10000).default(''),
    color: safeColor.default('#334155'),
    fontSize: z.string().trim().regex(/^\d{1,2}px$/).default('14px'),
    lineHeight: z.string().trim().regex(/^\d(?:\.\d)?$/).default('1.6'),
    align: safeAlign.default('left'),
    padding: safeSpacing.default('10px 24px'),
  })
  .strict();

const imageBlockSchema = z
  .object({
    id: blockId,
    type: z.literal('image'),
    src: safeImageUrl,
    alt: z.string().max(300).default(''),
    href: safeLinkUrl.optional(),
    width: z.string().trim().regex(PERCENT_OR_PX_REGEX).optional(),
    align: safeAlign.default('center'),
    borderRadius: z.string().trim().regex(/^\d{1,3}px$/).default('0px'),
    padding: safeSpacing.default('12px 24px'),
  })
  .strict();

const buttonBlockSchema = z
  .object({
    id: blockId,
    type: z.literal('button'),
    label: z.string().trim().min(1).max(120).default('Click Here'),
    href: safeLinkUrl,
    backgroundColor: safeColor.default('#4F46E5'),
    color: safeColor.default('#FFFFFF'),
    borderRadius: z.string().trim().regex(/^\d{1,3}px$/).default('8px'),
    fontSize: z.string().trim().regex(/^\d{1,2}px$/).default('14px'),
    align: safeAlign.default('center'),
    innerPadding: safeSpacing.default('12px 24px'),
    padding: safeSpacing.default('16px 24px'),
  })
  .strict();

const dividerBlockSchema = z
  .object({
    id: blockId,
    type: z.literal('divider'),
    color: safeColor.default('#E2E8F0'),
    borderWidth: z.string().trim().regex(/^\d{1,2}px$/).default('1px'),
    borderStyle: z.enum(['solid', 'dashed', 'dotted']).default('solid'),
    width: z.string().trim().regex(PERCENT_OR_PX_REGEX).default('100%'),
    padding: safeSpacing.default('12px 24px'),
  })
  .strict();

const spacerBlockSchema = z
  .object({
    id: blockId,
    type: z.literal('spacer'),
    height: z.string().trim().regex(/^\d{1,3}px$/).default('24px'),
  })
  .strict();

const socialLinkSchema = z
  .object({
    network: z.enum(['facebook', 'x', 'twitter', 'linkedin', 'instagram', 'youtube', 'github', 'web']),
    url: safeLinkUrl,
    label: z.string().max(40).optional(),
  })
  .strict();

const socialBlockSchema = z
  .object({
    id: blockId,
    type: z.literal('social'),
    align: safeAlign.default('center'),
    iconSize: z.string().trim().regex(/^\d{1,2}px$/).default('24px'),
    padding: safeSpacing.default('12px 24px'),
    links: z.array(socialLinkSchema).min(1).max(10),
  })
  .strict();

const htmlBlockSchema = z
  .object({
    id: blockId,
    type: z.literal('html'),
    content: z
      .string()
      .max(MAX_CUSTOM_HTML_CHARS, `Custom HTML block cannot exceed ${MAX_CUSTOM_HTML_CHARS} characters.`),
  })
  .strict();

export const blockSchema = z.discriminatedUnion('type', [
  headingBlockSchema,
  textBlockSchema,
  imageBlockSchema,
  buttonBlockSchema,
  dividerBlockSchema,
  spacerBlockSchema,
  socialBlockSchema,
  htmlBlockSchema,
]);

const columnSchema = z
  .object({
    id: blockId,
    width: z.string().trim().regex(PERCENT_OR_PX_REGEX).optional(),
    backgroundColor: safeColor.optional(),
    padding: safeSpacing.optional(),
    verticalAlign: z.enum(['top', 'middle', 'bottom']).optional(),
    blocks: z.array(blockSchema).max(MAX_BLOCKS_PER_COLUMN),
  })
  .strict();

const sectionSchema = z
  .object({
    id: blockId,
    role: z.enum(['header', 'body', 'footer']).default('body'),
    backgroundColor: safeColor.default('#FFFFFF'),
    padding: safeSpacing.default('16px 0px'),
    columns: z.array(columnSchema).min(1).max(MAX_COLUMNS_PER_SECTION),
  })
  .strict();

const globalStylesSchema = z
  .object({
    backgroundColor: safeColor.default('#F5F7FB'),
    contentWidth: z.string().trim().regex(/^\d{3,4}px$/).default('600px'),
    fontFamily: safeFontFamily.default('Arial, Helvetica, sans-serif'),
    textColor: safeColor.default('#334155'),
    linkColor: safeColor.default('#4F46E5'),
  })
  .strict()
  .default({});

export const designJsonSchema = z
  .object({
    schemaVersion: z
      .number()
      .int()
      .refine((v) => v === SUPPORTED_SCHEMA_VERSION, {
        message: `Unsupported design schemaVersion. Supported version: ${SUPPORTED_SCHEMA_VERSION}.`,
      })
      .default(SUPPORTED_SCHEMA_VERSION),
    globalStyles: globalStylesSchema,
    sections: z.array(sectionSchema).max(MAX_SECTIONS),
  })
  .strict()
  .superRefine((design, ctx) => {
    let totalBlocks = 0;
    for (const section of design.sections) {
      for (const column of section.columns) {
        totalBlocks += column.blocks.length;
      }
    }

    if (totalBlocks > MAX_TOTAL_BLOCKS) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['sections'],
        message: `Template cannot contain more than ${MAX_TOTAL_BLOCKS} blocks.`,
      });
    }

    const byteSize = Buffer.byteLength(JSON.stringify(design), 'utf8');
    if (byteSize > MAX_DESIGN_JSON_BYTES) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [],
        message: `Template design JSON exceeds maximum allowed size of ${MAX_DESIGN_JSON_BYTES} bytes.`,
      });
    }
  });

export const templateIdParamSchema = z.string().uuid('Invalid template ID format.');

export const templateStatusSchema = z.enum(['DRAFT', 'PUBLISHED', 'ARCHIVED']);

export const listTemplatesQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    search: z.string().trim().max(150).optional(),
    status: templateStatusSchema.optional(),
    isStarter: z
      .preprocess((val) => {
        if (val === 'true' || val === true) return true;
        if (val === 'false' || val === false) return false;
        return undefined;
      }, z.boolean().optional()),
  })
  .strict();

export const createTemplateSchema = z
  .object({
    name: z
      .string({ required_error: 'Template name is required.' })
      .trim()
      .min(1, 'Template name is required.')
      .max(150, 'Template name must be at most 150 characters long.'),
    subject: z.string().trim().max(255).nullable().optional(),
    previewText: z.string().trim().max(255).nullable().optional(),
    status: templateStatusSchema.optional().default('DRAFT'),
    designJson: designJsonSchema,
    thumbnailUrl: safeImageUrl.nullable().optional(),
  })
  .strict();

export const updateTemplateSchema = z
  .object({
    name: z.string().trim().min(1).max(150).optional(),
    subject: z.string().trim().max(255).nullable().optional(),
    previewText: z.string().trim().max(255).nullable().optional(),
    status: templateStatusSchema.optional(),
    designJson: designJsonSchema.optional(),
    thumbnailUrl: safeImageUrl.nullable().optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided for update.',
  });

export const compileTemplateSchema = z
  .object({
    designJson: designJsonSchema.optional(),
    subject: z.string().trim().max(255).nullable().optional(),
    previewText: z.string().trim().max(255).nullable().optional(),
  })
  .strict();
