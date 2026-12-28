import { BadRequestException } from '@nestjs/common';
import { z } from 'zod';
import {
  MAX_CONDITION_VALUE_LENGTH,
  MAX_CONDITIONS_PER_GROUP,
  MAX_IN_LAST_DAYS,
  MAX_SEGMENT_GROUPS,
  MAX_TOTAL_CONDITIONS,
  OPERATORS_BY_DATA_TYPE,
  SEGMENT_MATCH_TYPES,
  STANDARD_FIELD_MAP,
  VALUELESS_OPERATORS,
} from './segments.constants';

export const uuidParamSchema = z.string().uuid('Invalid identifier format.');

const CUSTOM_FIELD_REF_REGEX = /^cf:([a-z][a-z0-9_]{0,63})$/;
const ISO_DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const ALL_OPERATORS = Array.from(
  new Set(Object.values(OPERATORS_BY_DATA_TYPE).flat()),
);

const conditionSchema = z
  .object({
    field: z
      .string({ required_error: 'Filter field is required.' })
      .trim()
      .min(1, 'Filter field is required.')
      .max(80, 'Filter field identifier is too long.'),
    operator: z.enum(ALL_OPERATORS, {
      errorMap: () => ({ message: 'Unsupported filter operator.' }),
    }),
    value: z
      .union([z.string().max(MAX_CONDITION_VALUE_LENGTH), z.number().finite(), z.boolean(), z.null()])
      .optional(),
  })
  .strict();

const groupSchema = z
  .object({
    matchType: z.enum(SEGMENT_MATCH_TYPES).default('ALL'),
    conditions: z
      .array(conditionSchema)
      .min(1, 'Each condition group must contain at least one condition.')
      .max(
        MAX_CONDITIONS_PER_GROUP,
        `A condition group cannot exceed ${MAX_CONDITIONS_PER_GROUP} conditions.`,
      ),
  })
  .strict();

export const segmentFilterConfigSchema = z
  .object({
    matchType: z.enum(SEGMENT_MATCH_TYPES).default('ALL'),
    groups: z
      .array(groupSchema)
      .min(1, 'At least one condition group is required.')
      .max(MAX_SEGMENT_GROUPS, `A segment cannot exceed ${MAX_SEGMENT_GROUPS} condition groups.`),
  })
  .strict()
  .superRefine((config, ctx) => {
    const totalConditions = config.groups.reduce(
      (sum, group) => sum + group.conditions.length,
      0,
    );
    if (totalConditions > MAX_TOTAL_CONDITIONS) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['groups'],
        message: `A segment cannot exceed ${MAX_TOTAL_CONDITIONS} total conditions.`,
      });
    }
  });

export const createSegmentSchema = z
  .object({
    name: z
      .string({ required_error: 'Segment name is required.' })
      .trim()
      .min(1, 'Segment name is required.')
      .max(150, 'Segment name must be 150 characters or fewer.'),
    description: z
      .string()
      .trim()
      .max(500, 'Description must be 500 characters or fewer.')
      .nullable()
      .optional()
      .transform((val) => {
        if (val === undefined) return undefined;
        if (val === null || val === '') return null;
        return val;
      }),
    matchType: z.enum(SEGMENT_MATCH_TYPES).optional(),
    filterConfig: segmentFilterConfigSchema,
  })
  .strict();

export const updateSegmentSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, 'Segment name cannot be empty.')
      .max(150, 'Segment name must be 150 characters or fewer.')
      .optional(),
    description: z
      .string()
      .trim()
      .max(500, 'Description must be 500 characters or fewer.')
      .nullable()
      .optional()
      .transform((val) => {
        if (val === undefined) return undefined;
        if (val === null || val === '') return null;
        return val;
      }),
    matchType: z.enum(SEGMENT_MATCH_TYPES).optional(),
    filterConfig: segmentFilterConfigSchema.optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided for update.',
  });

export const previewSegmentSchema = z
  .object({
    filterConfig: segmentFilterConfigSchema,
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    search: z.string().trim().max(255).optional(),
    eligibleOnly: z.boolean().optional().default(false),
    includeCatchAll: z.boolean().optional().default(true),
  })
  .strict();

export const listSegmentsQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    search: z.string().trim().max(150).optional(),
    matchType: z.enum(SEGMENT_MATCH_TYPES).optional(),
  })
  .strict();

export const segmentContactsQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    search: z.string().trim().max(255).optional(),
    eligibleOnly: z
      .union([z.boolean(), z.enum(['true', 'false'])])
      .optional()
      .transform((v) => v === true || v === 'true'),
    includeCatchAll: z
      .union([z.boolean(), z.enum(['true', 'false'])])
      .optional()
      .transform((v) => (v === undefined ? true : v === true || v === 'true')),
  })
  .strict();

function isValidIsoDate(raw) {
  if (typeof raw !== 'string') return false;
  const datePart = raw.trim().slice(0, 10);
  if (!ISO_DATE_ONLY_REGEX.test(datePart)) return false;
  const parsed = new Date(`${datePart}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === datePart;
}

/**
 * Validates every condition's field, operator, and value against standard metadata
 * AND the organization's CustomFieldDefinitions.
 * Rejects unknown fields, mismatched operators, SQL-unsafe keys, and bad values.
 */
export function validateAndResolveFilterConfig(filterConfig, customFieldDefs = []) {
  const parsed = segmentFilterConfigSchema.safeParse(filterConfig);
  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message || 'Invalid segment filter configuration.';
    throw new BadRequestException({
      code: 'INVALID_SEGMENT_FILTER',
      message,
      errors: parsed.error.issues.map((i) => ({
        path: i.path.join('.'),
        message: i.message,
      })),
    });
  }

  const defByKey = new Map(customFieldDefs.map((def) => [def.key, def]));

  const resolvedGroups = parsed.data.groups.map((group) => {
    const resolvedConditions = group.conditions.map((cond) => {
      const standardField = STANDARD_FIELD_MAP.get(cond.field);
      let fieldMeta = null;

      if (standardField) {
        fieldMeta = {
          kind: 'STANDARD',
          key: standardField.key,
          dataType: standardField.dataType,
          column: standardField.column,
          options: standardField.options || null,
        };
      } else {
        const cfMatch = CUSTOM_FIELD_REF_REGEX.exec(cond.field);
        if (!cfMatch) {
          throw new BadRequestException({
            code: 'INVALID_SEGMENT_FILTER',
            message: `Unsupported filter field "${cond.field}".`,
          });
        }
        const cfKey = cfMatch[1];
        const def = defByKey.get(cfKey);
        if (!def) {
          throw new BadRequestException({
            code: 'INVALID_SEGMENT_FILTER',
            message: `Custom field "${cfKey}" does not exist in this organization.`,
          });
        }
        const dataType =
          def.fieldType === 'TEXT' ? 'STRING' : def.fieldType;
        fieldMeta = {
          kind: 'CUSTOM',
          key: cond.field,
          customFieldKey: cfKey,
          dataType,
          options: Array.isArray(def.options) ? def.options : null,
        };
      }

      const allowedOps = OPERATORS_BY_DATA_TYPE[fieldMeta.dataType] || [];
      if (!allowedOps.includes(cond.operator)) {
        throw new BadRequestException({
          code: 'INVALID_SEGMENT_FILTER',
          message: `Operator "${cond.operator}" is not allowed for field "${cond.field}" (${fieldMeta.dataType}).`,
        });
      }

      let normalizedValue = null;
      if (!VALUELESS_OPERATORS.has(cond.operator)) {
        const rawVal = cond.value;

        if (fieldMeta.dataType === 'STRING') {
          if (typeof rawVal !== 'string' || rawVal.trim().length === 0) {
            throw new BadRequestException({
              code: 'INVALID_SEGMENT_FILTER',
              message: `Field "${cond.field}" requires a non-empty text value.`,
            });
          }
          normalizedValue = rawVal.trim();
        } else if (fieldMeta.dataType === 'ENUM' || fieldMeta.dataType === 'NULLABLE_ENUM' || fieldMeta.dataType === 'DROPDOWN') {
          const allowedValues = fieldMeta.options || [];
          if (typeof rawVal !== 'string' || !allowedValues.includes(rawVal)) {
            throw new BadRequestException({
              code: 'INVALID_SEGMENT_FILTER',
              message: `Invalid value "${String(rawVal ?? '')}" for field "${cond.field}".`,
            });
          }
          normalizedValue = rawVal;
        } else if (fieldMeta.dataType === 'LIST' || fieldMeta.dataType === 'TAG') {
          if (typeof rawVal !== 'string' || !UUID_REGEX.test(rawVal.trim())) {
            throw new BadRequestException({
              code: 'INVALID_SEGMENT_FILTER',
              message: `Field "${cond.field}" requires a valid UUID identifier.`,
            });
          }
          normalizedValue = rawVal.trim();
        } else if (fieldMeta.dataType === 'NUMBER') {
          const num =
            typeof rawVal === 'number'
              ? rawVal
              : typeof rawVal === 'string' && rawVal.trim() !== ''
                ? Number(rawVal)
                : NaN;
          if (!Number.isFinite(num)) {
            throw new BadRequestException({
              code: 'INVALID_SEGMENT_FILTER',
              message: `Field "${cond.field}" requires a valid numeric value.`,
            });
          }
          normalizedValue = num;
        } else if (fieldMeta.dataType === 'DATE') {
          if (cond.operator === 'in_last_days') {
            const days =
              typeof rawVal === 'number'
                ? rawVal
                : typeof rawVal === 'string' && rawVal.trim() !== ''
                  ? Number(rawVal)
                  : NaN;
            if (!Number.isInteger(days) || days < 1 || days > MAX_IN_LAST_DAYS) {
              throw new BadRequestException({
                code: 'INVALID_SEGMENT_FILTER',
                message: `Operator "in_last_days" requires an integer between 1 and ${MAX_IN_LAST_DAYS}.`,
              });
            }
            normalizedValue = days;
          } else {
            if (!isValidIsoDate(rawVal)) {
              throw new BadRequestException({
                code: 'INVALID_SEGMENT_FILTER',
                message: `Field "${cond.field}" requires a valid YYYY-MM-DD date.`,
              });
            }
            normalizedValue = String(rawVal).trim().slice(0, 10);
          }
        } else if (fieldMeta.dataType === 'BOOLEAN') {
          if (typeof rawVal === 'boolean') {
            normalizedValue = rawVal;
          } else if (rawVal === 'true' || rawVal === 'false') {
            normalizedValue = rawVal === 'true';
          } else {
            throw new BadRequestException({
              code: 'INVALID_SEGMENT_FILTER',
              message: `Field "${cond.field}" requires a boolean (true or false) value.`,
            });
          }
        }
      }

      return {
        field: cond.field,
        operator: cond.operator,
        value: normalizedValue,
        meta: fieldMeta,
      };
    });

    return {
      matchType: group.matchType,
      conditions: resolvedConditions,
    };
  });

  // Return canonical storable filterConfig (without internal `meta`) + resolved tree for SQL builder
  const canonicalConfig = {
    matchType: parsed.data.matchType,
    groups: resolvedGroups.map((g) => ({
      matchType: g.matchType,
      conditions: g.conditions.map((c) => ({
        field: c.field,
        operator: c.operator,
        ...(VALUELESS_OPERATORS.has(c.operator) ? {} : { value: c.value }),
      })),
    })),
  };

  return {
    canonicalConfig,
    resolved: {
      matchType: parsed.data.matchType,
      groups: resolvedGroups,
    },
  };
}
