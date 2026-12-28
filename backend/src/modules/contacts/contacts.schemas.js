import { BadRequestException } from '@nestjs/common';
import { z } from 'zod';

export const uuidParamSchema = z.string().uuid('Invalid identifier format.');

export const CONTACT_STATUSES = [
  'PENDING',
  'SUBSCRIBED',
  'UNSUBSCRIBED',
  'BOUNCED',
  'COMPLAINED',
];

export const CONSENT_STATUSES = ['UNKNOWN', 'GRANTED', 'DENIED', 'WITHDRAWN'];

export const CUSTOM_FIELD_TYPES = [
  'TEXT',
  'NUMBER',
  'DATE',
  'BOOLEAN',
  'DROPDOWN',
];

const CUSTOM_FIELD_KEY_REGEX = /^[a-z][a-z0-9_]{0,63}$/;
const HEX_COLOR_REGEX = /^#[0-9a-fA-F]{6}$/;
const MAX_CUSTOM_FIELDS_JSON_BYTES = 32 * 1024;
const MAX_CUSTOM_FIELD_KEYS = 50;
const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2}))?$/;

export function normalizeEmail(email) {
  if (typeof email !== 'string') return '';
  return email.trim().toLowerCase();
}

const optionalTrimmedString = (max) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .optional()
    .transform((val) => {
      if (val === undefined) return undefined;
      if (val === null || val === '') return null;
      return val;
    });

const emailSchema = z
  .string({ required_error: 'Email address is required.' })
  .trim()
  .toLowerCase()
  .min(3, 'Invalid email address.')
  .max(255, 'Email address must be 255 characters or fewer.')
  .email('Invalid email address format.');

const customFieldsObjectSchema = z
  .record(z.string().regex(CUSTOM_FIELD_KEY_REGEX, 'Invalid custom field key.'), z.any())
  .refine(
    (obj) => Object.keys(obj).length <= MAX_CUSTOM_FIELD_KEYS,
    `Custom fields cannot contain more than ${MAX_CUSTOM_FIELD_KEYS} keys.`,
  )
  .refine(
    (obj) => Buffer.byteLength(JSON.stringify(obj), 'utf8') <= MAX_CUSTOM_FIELDS_JSON_BYTES,
    'Custom fields payload exceeds the maximum allowed size.',
  );

export const createContactSchema = z
  .object({
    email: emailSchema,
    firstName: optionalTrimmedString(100),
    lastName: optionalTrimmedString(100),
    status: z.enum(CONTACT_STATUSES).optional(),
    phone: optionalTrimmedString(40),
    company: optionalTrimmedString(150),
    jobTitle: optionalTrimmedString(120),
    country: optionalTrimmedString(100),
    state: optionalTrimmedString(100),
    city: optionalTrimmedString(100),
    timezone: optionalTrimmedString(64),
    customFields: customFieldsObjectSchema.nullable().optional(),
    consentStatus: z.enum(CONSENT_STATUSES).optional(),
    consentSource: optionalTrimmedString(100),
    consentedAt: z.string().datetime({ offset: true }).nullable().optional(),
  })
  .strict();

export const updateContactSchema = z
  .object({
    email: emailSchema.optional(),
    firstName: optionalTrimmedString(100),
    lastName: optionalTrimmedString(100),
    status: z.enum(CONTACT_STATUSES).optional(),
    phone: optionalTrimmedString(40),
    company: optionalTrimmedString(150),
    jobTitle: optionalTrimmedString(120),
    country: optionalTrimmedString(100),
    state: optionalTrimmedString(100),
    city: optionalTrimmedString(100),
    timezone: optionalTrimmedString(64),
    customFields: customFieldsObjectSchema.nullable().optional(),
    consentStatus: z.enum(CONSENT_STATUSES).optional(),
    consentSource: optionalTrimmedString(100),
    consentedAt: z.string().datetime({ offset: true }).nullable().optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided for update.',
  });

export const listContactsQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    search: z.string().trim().max(255).optional(),
    status: z.enum(CONTACT_STATUSES).optional(),
    consentStatus: z.enum(CONSENT_STATUSES).optional(),
    listId: z.string().uuid('Invalid list ID format.').optional(),
    tagId: z.string().uuid('Invalid tag ID format.').optional(),
    sortBy: z.enum(['createdAt', 'name']).default('createdAt'),
    sortOrder: z.enum(['asc', 'desc']).default('desc'),
  })
  .strict();

export const createContactListSchema = z
  .object({
    name: z
      .string({ required_error: 'List name is required.' })
      .trim()
      .min(1, 'List name is required.')
      .max(120, 'List name must be 120 characters or fewer.'),
    description: optionalTrimmedString(500),
  })
  .strict();

export const updateContactListSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, 'List name cannot be empty.')
      .max(120, 'List name must be 120 characters or fewer.')
      .optional(),
    description: optionalTrimmedString(500),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided for update.',
  });

export const listContactListsQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    search: z.string().trim().max(120).optional(),
  })
  .strict();

export const assignContactsToListSchema = z
  .object({
    contactId: z.string().uuid('Invalid contact ID format.').optional(),
    contactIds: z
      .array(z.string().uuid('Invalid contact ID format.'))
      .min(1)
      .max(100)
      .optional(),
  })
  .strict()
  .refine((data) => Boolean(data.contactId || (data.contactIds && data.contactIds.length > 0)), {
    message: 'Provide contactId or a non-empty contactIds array.',
  });

export const createTagSchema = z
  .object({
    name: z
      .string({ required_error: 'Tag name is required.' })
      .trim()
      .min(1, 'Tag name is required.')
      .max(60, 'Tag name must be 60 characters or fewer.'),
    color: z
      .string()
      .trim()
      .regex(HEX_COLOR_REGEX, 'Tag color must be a valid 6-digit hex color (e.g. #4F46E5).')
      .default('#4F46E5'),
  })
  .strict();

export const updateTagSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, 'Tag name cannot be empty.')
      .max(60, 'Tag name must be 60 characters or fewer.')
      .optional(),
    color: z
      .string()
      .trim()
      .regex(HEX_COLOR_REGEX, 'Tag color must be a valid 6-digit hex color (e.g. #4F46E5).')
      .optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided for update.',
  });

export const assignTagsToContactSchema = z
  .object({
    tagId: z.string().uuid('Invalid tag ID format.').optional(),
    tagIds: z
      .array(z.string().uuid('Invalid tag ID format.'))
      .min(1)
      .max(50)
      .optional(),
  })
  .strict()
  .refine((data) => Boolean(data.tagId || (data.tagIds && data.tagIds.length > 0)), {
    message: 'Provide tagId or a non-empty tagIds array.',
  });

const dropdownOptionsSchema = z
  .array(z.string().trim().min(1).max(100))
  .min(1, 'Dropdown fields require at least one option.')
  .max(100, 'Dropdown fields cannot exceed 100 options.');

export const createCustomFieldSchema = z
  .object({
    name: z
      .string({ required_error: 'Field name is required.' })
      .trim()
      .min(1, 'Field name is required.')
      .max(100, 'Field name must be 100 characters or fewer.'),
    key: z
      .string({ required_error: 'Field key is required.' })
      .trim()
      .toLowerCase()
      .regex(
        CUSTOM_FIELD_KEY_REGEX,
        'Field key must start with a lowercase letter and contain only lowercase letters, numbers, and underscores.',
      ),
    fieldType: z.enum(CUSTOM_FIELD_TYPES),
    options: dropdownOptionsSchema.nullable().optional(),
    isRequired: z.boolean().default(false),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.fieldType === 'DROPDOWN' && (!data.options || data.options.length === 0)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['options'],
        message: 'Dropdown custom fields must define at least one option.',
      });
    }
    if (data.fieldType !== 'DROPDOWN' && data.options && data.options.length > 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['options'],
        message: 'Options can only be configured for DROPDOWN custom fields.',
      });
    }
  });

export const updateCustomFieldSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, 'Field name cannot be empty.')
      .max(100, 'Field name must be 100 characters or fewer.')
      .optional(),
    options: dropdownOptionsSchema.nullable().optional(),
    isRequired: z.boolean().optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided for update.',
  });

/**
 * Validates and normalizes GDPR / India DPDP consent transitions.
 * Never assumes consent is granted automatically.
 */
export function resolveConsentAndStatus({
  existing = null,
  input = {},
  now = new Date(),
}) {
  const nextConsentStatus =
    input.consentStatus ?? existing?.consentStatus ?? 'UNKNOWN';
  const nextStatus = input.status ?? existing?.status ?? 'PENDING';
  const nextConsentSource =
    input.consentSource !== undefined
      ? input.consentSource
      : (existing?.consentSource ?? null);

  if (nextConsentStatus === 'GRANTED' && !nextConsentSource) {
    throw new BadRequestException(
      'consentSource is required when consentStatus is GRANTED.',
    );
  }

  if (
    nextStatus === 'SUBSCRIBED' &&
    (nextConsentStatus === 'DENIED' || nextConsentStatus === 'WITHDRAWN')
  ) {
    throw new BadRequestException(
      'Contact status cannot be SUBSCRIBED when marketing consent is DENIED or WITHDRAWN.',
    );
  }

  const consentChanged =
    !existing ||
    input.consentStatus !== undefined ||
    input.consentSource !== undefined ||
    input.consentedAt !== undefined;

  let nextConsentedAt = existing?.consentedAt ?? null;
  if (input.consentedAt !== undefined) {
    nextConsentedAt = input.consentedAt ? new Date(input.consentedAt) : null;
  } else if (nextConsentStatus === 'GRANTED' && (!existing || existing.consentStatus !== 'GRANTED')) {
    nextConsentedAt = now;
  } else if (
    nextConsentStatus === 'DENIED' ||
    nextConsentStatus === 'UNKNOWN'
  ) {
    nextConsentedAt = null;
  }

  const nextConsentUpdatedAt = consentChanged && (input.consentStatus !== undefined || input.consentSource !== undefined || input.consentedAt !== undefined)
    ? now
    : (existing?.consentUpdatedAt ?? (nextConsentStatus !== 'UNKNOWN' ? now : null));

  return {
    status: nextStatus,
    consentStatus: nextConsentStatus,
    consentSource: nextConsentSource,
    consentedAt: nextConsentedAt,
    consentUpdatedAt: nextConsentUpdatedAt,
  };
}

/**
 * Validates contact customFields JSON against organization CustomFieldDefinitions.
 */
export function validateCustomFieldsAgainstDefinitions(
  customFields,
  definitions = [],
  { enforceRequired = true } = {},
) {
  const valueMap =
    customFields && typeof customFields === 'object' && !Array.isArray(customFields)
      ? customFields
      : {};

  const defByKey = new Map(definitions.map((def) => [def.key, def]));

  if (enforceRequired) {
    for (const def of definitions) {
      if (!def.isRequired) continue;
      const val = valueMap[def.key];
      if (val === undefined || val === null || val === '') {
        throw new BadRequestException(`Required custom field "${def.key}" is missing.`);
      }
    }
  }

  const normalized = {};
  for (const [key, rawVal] of Object.entries(valueMap)) {
    if (!CUSTOM_FIELD_KEY_REGEX.test(key)) {
      throw new BadRequestException(`Invalid custom field key "${key}".`);
    }

    if (rawVal === null || rawVal === undefined) {
      normalized[key] = null;
      continue;
    }

    const def = defByKey.get(key);
    if (!def) {
      if (
        typeof rawVal !== 'string' &&
        typeof rawVal !== 'number' &&
        typeof rawVal !== 'boolean'
      ) {
        throw new BadRequestException(
          `Custom field "${key}" must be a scalar string, number, boolean, or null.`,
        );
      }
      if (typeof rawVal === 'number' && !Number.isFinite(rawVal)) {
        throw new BadRequestException(`Custom field "${key}" must be a finite number.`);
      }
      normalized[key] = typeof rawVal === 'string' ? rawVal.slice(0, 1000) : rawVal;
      continue;
    }

    switch (def.fieldType) {
      case 'TEXT':
        if (typeof rawVal !== 'string' || rawVal.length > 1000) {
          throw new BadRequestException(
            `Custom field "${key}" must be a string (max 1000 characters).`,
          );
        }
        normalized[key] = rawVal.trim();
        break;

      case 'NUMBER':
        if (typeof rawVal !== 'number' || !Number.isFinite(rawVal)) {
          throw new BadRequestException(`Custom field "${key}" must be a valid finite number.`);
        }
        normalized[key] = rawVal;
        break;

      case 'DATE':
        if (
          typeof rawVal !== 'string' ||
          !ISO_DATE_REGEX.test(rawVal) ||
          Number.isNaN(Date.parse(rawVal))
        ) {
          throw new BadRequestException(
            `Custom field "${key}" must be a valid ISO date string.`,
          );
        }
        normalized[key] = rawVal;
        break;

      case 'BOOLEAN':
        if (typeof rawVal !== 'boolean') {
          throw new BadRequestException(`Custom field "${key}" must be a boolean.`);
        }
        normalized[key] = rawVal;
        break;

      case 'DROPDOWN': {
        const opts = Array.isArray(def.options) ? def.options : [];
        if (typeof rawVal !== 'string' || !opts.includes(rawVal)) {
          throw new BadRequestException(
            `Custom field "${key}" must match one of the configured dropdown options.`,
          );
        }
        normalized[key] = rawVal;
        break;
      }

      default:
        throw new BadRequestException(`Unsupported custom field type for "${key}".`);
    }
  }

  return Object.keys(normalized).length > 0 ? normalized : null;
}
