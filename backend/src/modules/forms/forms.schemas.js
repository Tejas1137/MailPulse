import { BadRequestException } from '@nestjs/common';
import { z } from 'zod';
import {
  CONTACT_ATTRIBUTE_MAPPINGS,
  FORM_FIELD_TYPES,
  FORM_STATUSES,
  FORM_SUBMISSION_STATUSES,
  MAX_FIELD_OPTIONS,
  MAX_FORM_FIELDS,
  MAX_SUBMISSION_PAYLOAD_BYTES,
} from './forms.constants';
import { isSafeHttpUrl, sanitizeHexColor, sanitizePlainText } from './forms-security.util';

export const uuidParamSchema = z.string().uuid('Invalid identifier format.');

export const slugParamSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(2, 'Public slug must be at least 2 characters.')
  .max(120, 'Public slug must be 120 characters or fewer.')
  .regex(
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
    'Public slug may only contain lowercase letters, numbers, and single hyphens.',
  );

const fieldKeySchema = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .regex(/^[a-z][a-z0-9_]*$/, 'Field key must start with a lowercase letter and use snake_case.');

const contactAttrSet = new Set(CONTACT_ATTRIBUTE_MAPPINGS);

export const formFieldSchema = z
  .object({
    key: fieldKeySchema,
    type: z.enum(FORM_FIELD_TYPES),
    label: z.string().trim().min(1, 'Field label is required.').max(120),
    placeholder: z.string().trim().max(160).optional().nullable(),
    required: z.boolean().default(false),
    mappingTarget: z.enum(['contact', 'custom', 'none']).default('none'),
    mappingKey: z.string().trim().max(64).optional().nullable(),
    options: z.array(z.string().trim().min(1).max(120)).max(MAX_FIELD_OPTIONS).optional().default([]),
  })
  .strict()
  .transform((field) => ({
    ...field,
    label: sanitizePlainText(field.label, 120),
    placeholder: field.placeholder ? sanitizePlainText(field.placeholder, 160) : null,
    options: (field.options || []).map((opt) => sanitizePlainText(opt, 120)).filter(Boolean),
  }))
  .superRefine((field, ctx) => {
    if (field.type === 'EMAIL') {
      if (!field.required) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['required'],
          message: 'Email field must be required.',
        });
      }
      if (field.mappingTarget !== 'contact' || field.mappingKey !== 'email') {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['mappingKey'],
          message: 'Email field must map to contact attribute "email".',
        });
      }
    }
    if (['DROPDOWN', 'RADIO'].includes(field.type) && field.options.length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['options'],
        message: `${field.type} field "${field.label}" requires at least one option.`,
      });
    }
    if (field.mappingTarget === 'contact' && field.mappingKey && !contactAttrSet.has(field.mappingKey)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['mappingKey'],
        message: `Unsupported contact attribute mapping "${field.mappingKey}".`,
      });
    }
    if (field.mappingTarget === 'custom' && !field.mappingKey) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['mappingKey'],
        message: 'Custom field mapping requires mappingKey.',
      });
    }
  });

export const consentConfigSchema = z
  .object({
    enabled: z.boolean().default(true),
    required: z.boolean().default(false),
    checkboxText: z.string().trim().min(5, 'Consent text must be at least 5 characters.').max(500),
    version: z.string().trim().min(1).max(32).default('v1'),
  })
  .strict()
  .transform((cfg) => ({
    ...cfg,
    checkboxText: sanitizePlainText(cfg.checkboxText, 500),
    version: sanitizePlainText(cfg.version, 32) || 'v1',
  }));

export const styleConfigSchema = z
  .object({
    primaryColor: z.string().optional().default('#4F46E5'),
    backgroundColor: z.string().optional().default('#FFFFFF'),
    borderRadius: z.coerce.number().int().min(0).max(32).optional().default(12),
    maxWidth: z.coerce.number().int().min(320).max(900).optional().default(560),
    buttonFullWidth: z.boolean().optional().default(true),
  })
  .strict()
  .transform((s) => ({
    ...s,
    primaryColor: sanitizeHexColor(s.primaryColor, '#4F46E5'),
    backgroundColor: sanitizeHexColor(s.backgroundColor, '#FFFFFF'),
  }));

const safeRedirectUrlSchema = z
  .string()
  .trim()
  .max(1024)
  .nullable()
  .optional()
  .refine((val) => !val || isSafeHttpUrl(val), {
    message: 'Redirect URL must be a valid http:// or https:// URL.',
  })
  .transform((val) => (val && val.length > 0 ? val : null));

export const createFormSchema = z
  .object({
    name: z.string().trim().min(2, 'Form name must be at least 2 characters.').max(150),
    publicSlug: slugParamSchema,
    heading: z.string().trim().max(200).optional().nullable(),
    description: z.string().trim().max(1000).optional().nullable(),
    submitButtonLabel: z.string().trim().min(1).max(80).default('Subscribe'),
    successMessage: z.string().trim().min(2).max(500).default('Thank you for subscribing!'),
    redirectUrl: safeRedirectUrlSchema,
    fieldsConfig: z.array(formFieldSchema).min(1).max(MAX_FORM_FIELDS),
    consentConfig: consentConfigSchema.optional().nullable(),
    styleConfig: styleConfigSchema.optional().nullable(),
    doubleOptInEnabled: z.boolean().optional().default(false),
    targetListId: z.string().uuid('Invalid target list ID.').optional().nullable(),
    tagIds: z.array(z.string().uuid('Invalid tag ID.')).max(20).optional().default([]),
    includeCatchAll: z.boolean().optional().default(true),
  })
  .strict()
  .transform((dto) => ({
    ...dto,
    name: sanitizePlainText(dto.name, 150),
    heading: dto.heading ? sanitizePlainText(dto.heading, 200) : null,
    description: dto.description ? sanitizePlainText(dto.description, 1000) : null,
    submitButtonLabel: sanitizePlainText(dto.submitButtonLabel, 80) || 'Subscribe',
    successMessage: sanitizePlainText(dto.successMessage, 500) || 'Thank you for subscribing!',
  }));

export const updateFormSchema = z
  .object({
    name: z.string().trim().min(2).max(150).optional(),
    publicSlug: slugParamSchema.optional(),
    heading: z.string().trim().max(200).optional().nullable(),
    description: z.string().trim().max(1000).optional().nullable(),
    submitButtonLabel: z.string().trim().min(1).max(80).optional(),
    successMessage: z.string().trim().min(2).max(500).optional(),
    redirectUrl: safeRedirectUrlSchema,
    fieldsConfig: z.array(formFieldSchema).min(1).max(MAX_FORM_FIELDS).optional(),
    consentConfig: consentConfigSchema.optional().nullable(),
    styleConfig: styleConfigSchema.optional().nullable(),
    doubleOptInEnabled: z.boolean().optional(),
    targetListId: z.string().uuid('Invalid target list ID.').optional().nullable(),
    tagIds: z.array(z.string().uuid('Invalid tag ID.')).max(20).optional(),
    includeCatchAll: z.boolean().optional(),
    expectedVersion: z.coerce.number().int().min(1).optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided for update.',
  })
  .transform((dto) => {
    const out = { ...dto };
    if (dto.name !== undefined) out.name = sanitizePlainText(dto.name, 150);
    if (dto.heading !== undefined) out.heading = dto.heading ? sanitizePlainText(dto.heading, 200) : null;
    if (dto.description !== undefined) out.description = dto.description ? sanitizePlainText(dto.description, 1000) : null;
    if (dto.submitButtonLabel !== undefined) out.submitButtonLabel = sanitizePlainText(dto.submitButtonLabel, 80);
    if (dto.successMessage !== undefined) out.successMessage = sanitizePlainText(dto.successMessage, 500);
    return out;
  });

export const listFormsQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    search: z.string().trim().max(150).optional(),
    status: z.enum(FORM_STATUSES).optional(),
  })
  .strict();

export const listSubmissionsQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    search: z.string().trim().max(255).optional(),
    status: z.enum(FORM_SUBMISSION_STATUSES).optional(),
  })
  .strict();

export const publicSubmitSchema = z
  .object({
    values: z
      .record(z.string().max(64), z.any())
      .refine(
        (obj) => Buffer.byteLength(JSON.stringify(obj), 'utf8') <= MAX_SUBMISSION_PAYLOAD_BYTES,
        'Submission payload is too large.',
      ),
    consentAccepted: z.boolean().optional().default(false),
    clientSubmissionId: z.string().trim().max(100).optional(),
    _mp_website: z.string().max(200).optional(),
  })
  .strict();

/**
 * Pure structural validator for form publishing (ensures exactly 1 EMAIL field,
 * unique keys, valid mappings, and safe redirect URL).
 */
export function validateFormConfiguration(form = {}) {
  const errors = [];
  const warnings = [];
  const fields = Array.isArray(form.fieldsConfig) ? form.fieldsConfig : [];

  if (fields.length === 0) {
    errors.push({ code: 'NO_FIELDS', message: 'Form must contain at least one field.' });
  }

  const seenKeys = new Set();
  let emailFieldCount = 0;

  for (const field of fields) {
    if (seenKeys.has(field.key)) {
      errors.push({
        code: 'DUPLICATE_FIELD_KEY',
        message: `Duplicate field key "${field.key}".`,
      });
    }
    seenKeys.add(field.key);
    if (field.type === 'EMAIL') emailFieldCount += 1;
    if (['DROPDOWN', 'RADIO'].includes(field.type) && (!Array.isArray(field.options) || field.options.length === 0)) {
      errors.push({
        code: 'MISSING_OPTIONS',
        message: `Field "${field.label}" requires at least one option.`,
      });
    }
  }

  if (emailFieldCount !== 1) {
    errors.push({
      code: 'INVALID_EMAIL_FIELD_COUNT',
      message: `Form must contain exactly 1 Email field (found ${emailFieldCount}).`,
    });
  }

  if (form.redirectUrl && !isSafeHttpUrl(form.redirectUrl)) {
    errors.push({
      code: 'UNSAFE_REDIRECT_URL',
      message: 'Redirect URL must be a valid http:// or https:// URL.',
    });
  }

  if (form.doubleOptInEnabled) {
    warnings.push({
      code: 'SMTP_DISABLED_DOUBLE_OPT_IN',
      message:
        'Double opt-in confirmation emails will remain pending while SMTP_ENABLED=false. No real emails are sent.',
    });
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  };
}

export function parseWithZod(schema, input) {
  const result = schema.safeParse(input);
  if (!result.success) {
    const first = result.error.issues[0];
    const field = first?.path?.length ? `${first.path.join('.')}: ` : '';
    throw new BadRequestException({
      code: 'VALIDATION_ERROR',
      message: `${field}${first?.message || 'Invalid request payload.'}`,
      issues: result.error.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      })),
    });
  }
  return result.data;
}
