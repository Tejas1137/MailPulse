import { BadRequestException } from '@nestjs/common';
import { z } from 'zod';
import {
  isSafeHttpUrl,
  sanitizeHexColor,
  sanitizePlainText,
} from '../forms/forms-security.util';
import {
  LANDING_PAGE_SECTION_TYPES,
  LANDING_PAGE_STATUSES,
  MAX_LANDING_PAGE_SECTIONS,
} from './landing-pages.constants';

export const uuidParamSchema = z.string().uuid('Invalid identifier format.');

export const slugParamSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(2, 'Public slug must be at least 2 characters.')
  .max(120)
  .regex(
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
    'Public slug may only contain lowercase letters, numbers, and single hyphens.',
  );

const optionalSafeUrl = z
  .string()
  .trim()
  .max(1024)
  .nullable()
  .optional()
  .refine((val) => !val || isSafeHttpUrl(val), {
    message: 'URL must be a valid http:// or https:// URL.',
  })
  .transform((val) => (val && val.length > 0 ? val : null));

const safeText = (max) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .nullable()
    .transform((v) => (v ? sanitizePlainText(v, max) : null));

export const sectionSchema = z
  .object({
    id: z.string().trim().min(1).max(64).regex(/^[a-zA-Z0-9_-]+$/),
    type: z.enum(LANDING_PAGE_SECTION_TYPES),
    style: z
      .object({
        backgroundColor: z.string().optional(),
        textAlign: z.enum(['left', 'center', 'right']).optional().default('left'),
        paddingY: z.coerce.number().int().min(8).max(160).optional().default(40),
      })
      .optional()
      .transform((s) => ({
        backgroundColor: sanitizeHexColor(s?.backgroundColor || '#FFFFFF', '#FFFFFF'),
        textAlign: s?.textAlign || 'left',
        paddingY: s?.paddingY ?? 40,
      })),
    content: z.record(z.any()).default({}),
  })
  .strict()
  .transform((section) => {
    const raw = section.content || {};
    const clean = {};

    if (typeof raw.heading === 'string') clean.heading = sanitizePlainText(raw.heading, 200);
    if (typeof raw.subheading === 'string') clean.subheading = sanitizePlainText(raw.subheading, 400);
    if (typeof raw.body === 'string') clean.body = sanitizePlainText(raw.body, 3000);
    if (typeof raw.buttonLabel === 'string') clean.buttonLabel = sanitizePlainText(raw.buttonLabel, 80);
    if (typeof raw.buttonUrl === 'string' && raw.buttonUrl.trim()) {
      clean.buttonUrl = raw.buttonUrl.trim();
    }
    if (typeof raw.imageUrl === 'string' && raw.imageUrl.trim()) {
      clean.imageUrl = raw.imageUrl.trim();
    }
    if (typeof raw.imageAlt === 'string') clean.imageAlt = sanitizePlainText(raw.imageAlt, 200);
    if (typeof raw.formSlug === 'string' && raw.formSlug.trim()) {
      clean.formSlug = raw.formSlug.trim().toLowerCase();
    }
    if (typeof raw.copyright === 'string') clean.copyright = sanitizePlainText(raw.copyright, 200);
    if (Array.isArray(raw.items)) {
      clean.items = raw.items.slice(0, 12).map((item) => ({
        title: typeof item?.title === 'string' ? sanitizePlainText(item.title, 120) : '',
        description: typeof item?.description === 'string' ? sanitizePlainText(item.description, 400) : '',
        author: typeof item?.author === 'string' ? sanitizePlainText(item.author, 100) : '',
        role: typeof item?.role === 'string' ? sanitizePlainText(item.role, 100) : '',
      }));
    }

    return {
      ...section,
      content: clean,
    };
  })
  .superRefine((section, ctx) => {
    if (section.content.buttonUrl && !isSafeHttpUrl(section.content.buttonUrl)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['content', 'buttonUrl'],
        message: 'Button URL must be a valid http:// or https:// URL.',
      });
    }
    if (section.content.imageUrl && !isSafeHttpUrl(section.content.imageUrl)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['content', 'imageUrl'],
        message: 'Image URL must be a valid http:// or https:// URL.',
      });
    }
    if (section.type === 'SIGNUP_FORM' && section.content.formSlug) {
      if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(section.content.formSlug)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['content', 'formSlug'],
          message: 'Embedded form slug format is invalid.',
        });
      }
    }
  });

export const pageSettingsSchema = z
  .object({
    backgroundColor: z.string().optional().default('#F8FAFC'),
    primaryColor: z.string().optional().default('#4F46E5'),
    maxWidth: z.coerce.number().int().min(480).max(1440).optional().default(1080),
  })
  .strict()
  .transform((s) => ({
    backgroundColor: sanitizeHexColor(s.backgroundColor, '#F8FAFC'),
    primaryColor: sanitizeHexColor(s.primaryColor, '#4F46E5'),
    maxWidth: s.maxWidth,
  }));

export const createLandingPageSchema = z
  .object({
    name: z.string().trim().min(2).max(150),
    publicSlug: slugParamSchema,
    sectionsConfig: z.array(sectionSchema).max(MAX_LANDING_PAGE_SECTIONS).default([]),
    pageSettings: pageSettingsSchema.optional().nullable(),
    seoTitle: safeText(160),
    seoDescription: safeText(320),
    socialTitle: safeText(160),
    socialImageUrl: optionalSafeUrl,
    canonicalUrl: optionalSafeUrl,
  })
  .strict()
  .transform((dto) => ({
    ...dto,
    name: sanitizePlainText(dto.name, 150),
  }));

export const updateLandingPageSchema = z
  .object({
    name: z.string().trim().min(2).max(150).optional(),
    publicSlug: slugParamSchema.optional(),
    sectionsConfig: z.array(sectionSchema).max(MAX_LANDING_PAGE_SECTIONS).optional(),
    pageSettings: pageSettingsSchema.optional().nullable(),
    seoTitle: safeText(160),
    seoDescription: safeText(320),
    socialTitle: safeText(160),
    socialImageUrl: optionalSafeUrl,
    canonicalUrl: optionalSafeUrl,
    expectedVersion: z.coerce.number().int().min(1).optional(),
  })
  .strict()
  .refine((d) => Object.keys(d).length > 0, {
    message: 'At least one field must be provided for update.',
  })
  .transform((dto) => ({
    ...dto,
    ...(dto.name !== undefined ? { name: sanitizePlainText(dto.name, 150) } : {}),
  }));

export const listLandingPagesQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    search: z.string().trim().max(150).optional(),
    status: z.enum(LANDING_PAGE_STATUSES).optional(),
  })
  .strict();

export const analyticsQuerySchema = z
  .object({
    fromDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    toDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  })
  .strict();

export function parseWithZod(schema, input) {
  const result = schema.safeParse(input);
  if (!result.success) {
    const first = result.error.issues[0];
    const field = first?.path?.length ? `${first.path.join('.')}: ` : '';
    throw new BadRequestException({
      code: 'VALIDATION_ERROR',
      message: `${field}${first?.message || 'Invalid request payload.'}`,
    });
  }
  return result.data;
}
