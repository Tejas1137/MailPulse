import { BadRequestException } from '@nestjs/common';
import { z } from 'zod';
import {
  ALLOWED_CONTACT_UPDATE_FIELDS,
  AUTOMATION_ACTION_SUBTYPES,
  AUTOMATION_CONDITION_SUBTYPES,
  AUTOMATION_EXECUTION_STATUSES,
  AUTOMATION_NODE_TYPES,
  AUTOMATION_TRIGGER_TYPES,
  AUTOMATION_WAIT_SUBTYPES,
  AUTOMATION_WORKFLOW_STATUSES,
  CONDITION_FIELDS,
  CONDITION_OPERATORS,
  MAX_CONDITION_RULES,
  MAX_NODES_PER_WORKFLOW,
  MAX_STEPS_PER_EXECUTION_DEFAULT,
  MAX_STEPS_PER_EXECUTION_LIMIT,
  MAX_WAIT_DAYS,
  WAIT_UNITS,
} from './automations.constants';

export const uuidParamSchema = z.string().uuid('Invalid identifier format.');

const nodeKeySchema = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .regex(/^[a-zA-Z0-9_-]+$/, 'Node key may only contain letters, numbers, underscores, and hyphens.');

const customFieldKeySchema = z.string().regex(/^[a-z][a-z0-9_]{0,63}$/, 'Invalid custom field key.');

export const triggerConfigSchema = z
  .object({
    listId: z.string().uuid('Invalid list ID.').optional().nullable(),
    tagId: z.string().uuid('Invalid tag ID.').optional().nullable(),
    formId: z.string().uuid('Invalid form ID.').optional().nullable(),
    updatedFields: z.array(z.string().trim().min(1).max(64)).max(20).optional(),
  })
  .strict();

export const conditionRuleSchema = z
  .object({
    field: z.enum(CONDITION_FIELDS),
    operator: z.enum(CONDITION_OPERATORS),
    customFieldKey: customFieldKeySchema.optional().nullable(),
    value: z.any().optional(),
  })
  .strict();

export const conditionConfigSchema = z
  .object({
    matchType: z.enum(['ALL', 'ANY']).default('ALL'),
    rules: z.array(conditionRuleSchema).min(1, 'At least one condition rule is required.').max(MAX_CONDITION_RULES),
  })
  .strict();

export const waitConfigSchema = z
  .object({
    duration: z.coerce.number().int().min(1, 'Wait duration must be at least 1.'),
    unit: z.enum(WAIT_UNITS).default('HOURS'),
  })
  .strict()
  .refine(
    (data) => {
      if (data.unit === 'MINUTES') return data.duration <= MAX_WAIT_DAYS * 24 * 60;
      if (data.unit === 'HOURS') return data.duration <= MAX_WAIT_DAYS * 24;
      return data.duration <= MAX_WAIT_DAYS;
    },
    { message: `Wait delay cannot exceed ${MAX_WAIT_DAYS} days.` },
  );

export const actionConfigSchema = z
  .object({
    tagId: z.string().uuid('Invalid tag ID.').optional().nullable(),
    field: z.enum(ALLOWED_CONTACT_UPDATE_FIELDS).optional().nullable(),
    customFieldKey: customFieldKeySchema.optional().nullable(),
    value: z.union([z.string().max(500), z.number(), z.boolean(), z.null()]).optional(),
    templateId: z.string().uuid('Invalid template ID.').optional().nullable(),
    campaignId: z.string().uuid('Invalid campaign ID.').optional().nullable(),
    subject: z.string().trim().min(1).max(255).optional().nullable(),
    previewText: z.string().trim().max(255).optional().nullable(),
    fromName: z.string().trim().max(120).optional().nullable(),
    fromEmail: z.string().trim().email('Invalid sender email.').max(255).optional().nullable(),
    includeCatchAll: z.boolean().optional(),
  })
  .strict();

export const automationNodeInputSchema = z
  .object({
    nodeKey: nodeKeySchema,
    nodeType: z.enum(AUTOMATION_NODE_TYPES),
    subType: z.string().trim().min(1).max(60),
    label: z.string().trim().min(1).max(150),
    config: z.record(z.any()).optional().nullable(),
    positionX: z.coerce.number().int().min(-10000).max(10000).default(0),
    positionY: z.coerce.number().int().min(-10000).max(10000).default(0),
    nextNodeKey: nodeKeySchema.optional().nullable(),
    trueNodeKey: nodeKeySchema.optional().nullable(),
    falseNodeKey: nodeKeySchema.optional().nullable(),
  })
  .strict()
  .superRefine((node, ctx) => {
    if (node.nodeType === 'TRIGGER' && !AUTOMATION_TRIGGER_TYPES.includes(node.subType)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['subType'],
        message: `Unsupported trigger type "${node.subType}".`,
      });
    }
    if (node.nodeType === 'ACTION' && !AUTOMATION_ACTION_SUBTYPES.includes(node.subType)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['subType'],
        message: `Unsupported action type "${node.subType}".`,
      });
    }
    if (node.nodeType === 'CONDITION' && !AUTOMATION_CONDITION_SUBTYPES.includes(node.subType)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['subType'],
        message: `Unsupported condition type "${node.subType}".`,
      });
    }
    if (node.nodeType === 'WAIT' && !AUTOMATION_WAIT_SUBTYPES.includes(node.subType)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['subType'],
        message: `Unsupported wait type "${node.subType}".`,
      });
    }
  });

export const createWorkflowSchema = z
  .object({
    name: z.string().trim().min(2, 'Workflow name must be at least 2 characters.').max(150),
    description: z.string().trim().max(500).optional().nullable(),
    triggerType: z.enum(AUTOMATION_TRIGGER_TYPES),
    triggerConfig: triggerConfigSchema.optional().nullable(),
    maxStepsPerExecution: z.coerce
      .number()
      .int()
      .min(1)
      .max(MAX_STEPS_PER_EXECUTION_LIMIT)
      .default(MAX_STEPS_PER_EXECUTION_DEFAULT),
    nodes: z.array(automationNodeInputSchema).max(MAX_NODES_PER_WORKFLOW).optional(),
  })
  .strict();

export const updateWorkflowSchema = z
  .object({
    name: z.string().trim().min(2).max(150).optional(),
    description: z.string().trim().max(500).optional().nullable(),
    triggerType: z.enum(AUTOMATION_TRIGGER_TYPES).optional(),
    triggerConfig: triggerConfigSchema.optional().nullable(),
    maxStepsPerExecution: z.coerce
      .number()
      .int()
      .min(1)
      .max(MAX_STEPS_PER_EXECUTION_LIMIT)
      .optional(),
    nodes: z.array(automationNodeInputSchema).max(MAX_NODES_PER_WORKFLOW).optional(),
    expectedVersion: z.coerce.number().int().min(1).optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided for update.',
  });

export const listWorkflowsQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    search: z.string().trim().max(150).optional(),
    status: z.enum(AUTOMATION_WORKFLOW_STATUSES).optional(),
    triggerType: z.enum(AUTOMATION_TRIGGER_TYPES).optional(),
  })
  .strict();

export const listExecutionsQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    status: z.enum(AUTOMATION_EXECUTION_STATUSES).optional(),
    search: z.string().trim().max(255).optional(),
    contactId: z.string().uuid().optional(),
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
      issues: result.error.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      })),
    });
  }
  return result.data;
}
