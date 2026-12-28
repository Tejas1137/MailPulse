import { z } from 'zod';
import { TEMPLATE_LIMITS } from '../constants/blockCatalog';
import { getDesignByteSize } from './designHelpers';

const COLOR_REGEX = /^(?:#[0-9a-fA-F]{3,8}|transparent)$/;
const SPACING_REGEX = /^(?:0|\d{1,3}px)(?:\s+(?:0|\d{1,3}px)){0,3}$/;
const FONT_FAMILY_REGEX = /^[a-zA-Z0-9\s,'"-]{1,120}$/;
const PERCENT_OR_PX_REGEX = /^(?:\d{1,3}%|\d{1,4}px)$/;
const PX_1_2_REGEX = /^\d{1,2}px$/;
const PX_1_3_REGEX = /^\d{1,3}px$/;
const PX_3_4_REGEX = /^\d{3,4}px$/;
const LINE_HEIGHT_REGEX = /^\d(?:\.\d)?$/;

export function isSafeUrl(value, { allowMailto = false } = {}) {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    const allowed = allowMailto ? ['http:', 'https:', 'mailto:'] : ['http:', 'https:'];
    return allowed.includes(parsed.protocol);
  } catch {
    return false;
  }
}

const safeColor = z.string().trim().regex(COLOR_REGEX, 'Use a hex color (e.g. #4F46E5) or "transparent".');
const safeSpacing = z
  .string()
  .trim()
  .regex(SPACING_REGEX, 'Use 1–4 spacing values like "16px" or "12px 24px".');
const safeFontFamily = z.string().trim().regex(FONT_FAMILY_REGEX, 'Invalid font family format.');
const safeAlign = z.enum(['left', 'center', 'right']);

const safeLinkUrl = z
  .string()
  .trim()
  .max(2048, 'URL must be at most 2048 characters.')
  .refine((val) => isSafeUrl(val, { allowMailto: true }), {
    message: 'Only http://, https://, and mailto: URLs are allowed.',
  });

const safeImageUrl = z
  .string()
  .trim()
  .max(2048, 'Image URL must be at most 2048 characters.')
  .refine((val) => isSafeUrl(val, { allowMailto: false }), {
    message: 'Image URLs must start with http:// or https://.',
  });

const blockId = z.string().trim().min(1).max(80);

const blockSchema = z.discriminatedUnion('type', [
  z
    .object({
      id: blockId,
      type: z.literal('heading'),
      text: z.string().max(500),
      level: z.enum(['h1', 'h2', 'h3']),
      color: safeColor,
      fontSize: z.string().trim().regex(PX_1_2_REGEX, 'Use px like "24px".'),
      fontWeight: z.enum(['400', '500', '600', '700', '800']),
      align: safeAlign,
      padding: safeSpacing,
    })
    .strict(),
  z
    .object({
      id: blockId,
      type: z.literal('text'),
      content: z.string().max(10000),
      color: safeColor,
      fontSize: z.string().trim().regex(PX_1_2_REGEX, 'Use px like "14px".'),
      lineHeight: z.string().trim().regex(LINE_HEIGHT_REGEX, 'Use format like "1.6".'),
      align: safeAlign,
      padding: safeSpacing,
    })
    .strict(),
  z
    .object({
      id: blockId,
      type: z.literal('image'),
      src: safeImageUrl,
      alt: z.string().max(300),
      href: safeLinkUrl.optional(),
      width: z.string().trim().regex(PERCENT_OR_PX_REGEX, 'Use % or px like "100%" or "400px".').optional(),
      align: safeAlign,
      borderRadius: z.string().trim().regex(PX_1_3_REGEX, 'Use px like "8px".'),
      padding: safeSpacing,
    })
    .strict(),
  z
    .object({
      id: blockId,
      type: z.literal('button'),
      label: z.string().trim().min(1, 'Button label is required.').max(120),
      href: safeLinkUrl,
      backgroundColor: safeColor,
      color: safeColor,
      borderRadius: z.string().trim().regex(PX_1_3_REGEX, 'Use px like "8px".'),
      fontSize: z.string().trim().regex(PX_1_2_REGEX, 'Use px like "14px".'),
      align: safeAlign,
      innerPadding: safeSpacing,
      padding: safeSpacing,
    })
    .strict(),
  z
    .object({
      id: blockId,
      type: z.literal('divider'),
      color: safeColor,
      borderWidth: z.string().trim().regex(PX_1_2_REGEX, 'Use px like "1px".'),
      borderStyle: z.enum(['solid', 'dashed', 'dotted']),
      width: z.string().trim().regex(PERCENT_OR_PX_REGEX, 'Use % or px like "100%".'),
      padding: safeSpacing,
    })
    .strict(),
  z
    .object({
      id: blockId,
      type: z.literal('spacer'),
      height: z.string().trim().regex(PX_1_3_REGEX, 'Use px like "24px".'),
    })
    .strict(),
  z
    .object({
      id: blockId,
      type: z.literal('social'),
      align: safeAlign,
      iconSize: z.string().trim().regex(PX_1_2_REGEX, 'Use px like "24px".'),
      padding: safeSpacing,
      links: z
        .array(
          z
            .object({
              network: z.enum([
                'facebook',
                'x',
                'twitter',
                'linkedin',
                'instagram',
                'youtube',
                'github',
                'web',
              ]),
              url: safeLinkUrl,
              label: z.string().max(40).optional(),
            })
            .strict(),
        )
        .min(1, 'Social block requires at least one link.')
        .max(TEMPLATE_LIMITS.MAX_SOCIAL_LINKS),
    })
    .strict(),
  z
    .object({
      id: blockId,
      type: z.literal('html'),
      content: z.string().max(TEMPLATE_LIMITS.MAX_CUSTOM_HTML_CHARS),
    })
    .strict(),
]);

const designSchema = z
  .object({
    schemaVersion: z.literal(TEMPLATE_LIMITS.SCHEMA_VERSION),
    globalStyles: z
      .object({
        backgroundColor: safeColor,
        contentWidth: z.string().trim().regex(PX_3_4_REGEX, 'Use width like "600px".'),
        fontFamily: safeFontFamily,
        textColor: safeColor,
        linkColor: safeColor,
      })
      .strict(),
    sections: z
      .array(
        z
          .object({
            id: blockId,
            role: z.enum(['header', 'body', 'footer']),
            backgroundColor: safeColor,
            padding: safeSpacing,
            columns: z
              .array(
                z
                  .object({
                    id: blockId,
                    width: z
                      .string()
                      .trim()
                      .regex(PERCENT_OR_PX_REGEX, 'Use % or px like "50%".')
                      .optional(),
                    backgroundColor: safeColor.optional(),
                    padding: safeSpacing.optional(),
                    verticalAlign: z.enum(['top', 'middle', 'bottom']).optional(),
                    blocks: z.array(blockSchema).max(TEMPLATE_LIMITS.MAX_BLOCKS_PER_COLUMN),
                  })
                  .strict(),
              )
              .min(1)
              .max(TEMPLATE_LIMITS.MAX_COLUMNS_PER_SECTION),
          })
          .strict(),
      )
      .max(TEMPLATE_LIMITS.MAX_SECTIONS),
  })
  .strict()
  .superRefine((design, ctx) => {
    let totalBlocks = 0;
    for (const section of design.sections) {
      for (const column of section.columns) {
        totalBlocks += column.blocks.length;
      }
    }
    if (totalBlocks > TEMPLATE_LIMITS.MAX_TOTAL_BLOCKS) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['sections'],
        message: `Template cannot exceed ${TEMPLATE_LIMITS.MAX_TOTAL_BLOCKS} total blocks.`,
      });
    }
    if (getDesignByteSize(design) > TEMPLATE_LIMITS.MAX_DESIGN_JSON_BYTES) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [],
        message: 'Design JSON exceeds the maximum allowed size of 512 KB.',
      });
    }
  });

export const saveTemplatePayloadSchema = z
  .object({
    name: z.string().trim().min(1, 'Template name is required.').max(150),
    subject: z.string().trim().max(255).nullable().optional(),
    previewText: z.string().trim().max(255).nullable().optional(),
    status: z.enum(['DRAFT', 'PUBLISHED', 'ARCHIVED']),
    designJson: designSchema,
  })
  .strict();

export function validateSavePayload(payload) {
  const result = saveTemplatePayloadSchema.safeParse(payload);
  if (result.success) {
    return { valid: true, data: result.data, errors: [] };
  }

  return {
    valid: false,
    data: null,
    errors: result.error.issues.map((issue) => ({
      path: issue.path.join('.'),
      message: issue.message,
    })),
  };
}

export const REGEX_PATTERNS = Object.freeze({
  COLOR_REGEX,
  SPACING_REGEX,
  FONT_FAMILY_REGEX,
  PERCENT_OR_PX_REGEX,
  PX_1_2_REGEX,
  PX_1_3_REGEX,
  PX_3_4_REGEX,
  LINE_HEIGHT_REGEX,
});
