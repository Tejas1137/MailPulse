import { z } from 'zod';

export const uuidParamSchema = z.string().uuid('Invalid identifier format.');

export const EXPERIMENT_TEST_TYPES = ['SUBJECT_LINE', 'SENDER_NAME', 'EMAIL_TEMPLATE'];
export const EXPERIMENT_METRICS = ['UNIQUE_CLICK_RATE', 'TRACKED_OPEN_RATE', 'DELIVERY_RATE'];
export const WINNER_SELECTION_MODES = ['MANUAL', 'RULE_BASED'];

const variantInputSchema = z
  .object({
    name: z
      .string({ required_error: 'Variant name is required.' })
      .trim()
      .min(1, 'Variant name is required.')
      .max(80, 'Variant name must be 80 characters or fewer.'),
    trafficPercent: z.coerce
      .number()
      .int('Traffic percentage must be a whole number.')
      .min(1, 'Each variant must receive at least 1% traffic.')
      .max(99, 'Each variant must receive at most 99% traffic.'),
    subject: z.string().trim().max(255).nullable().optional(),
    senderName: z.string().trim().max(120).nullable().optional(),
    templateId: z.string().uuid('Invalid template ID.').nullable().optional(),
    isControl: z.boolean().optional().default(false),
  })
  .strict();

function validateVariantsCollection(variants, ctx) {
  if (!Array.isArray(variants)) return;
  const total = variants.reduce((sum, v) => sum + (v.trafficPercent || 0), 0);
  if (total !== 100) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['variants'],
      message: `Total traffic distribution must equal 100% (currently ${total}%).`,
    });
  }
  const seenNames = new Set();
  for (const v of variants) {
    const key = String(v.name || '').trim().toLowerCase();
    if (seenNames.has(key)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['variants'],
        message: `Duplicate variant name "${v.name}".`,
      });
    }
    seenNames.add(key);
  }
}

export const createExperimentSchema = z
  .object({
    name: z
      .string({ required_error: 'Experiment name is required.' })
      .trim()
      .min(1, 'Experiment name is required.')
      .max(150, 'Experiment name must be 150 characters or fewer.'),
    description: z.string().trim().max(500).nullable().optional(),
    testType: z.enum(EXPERIMENT_TEST_TYPES),
    winningMetric: z.enum(EXPERIMENT_METRICS).optional().default('UNIQUE_CLICK_RATE'),
    selectionMode: z.enum(WINNER_SELECTION_MODES).optional().default('MANUAL'),
    minSampleSize: z.coerce.number().int().min(10).max(100000).optional().default(50),
    minObservationHours: z.coerce.number().int().min(1).max(720).optional().default(24),
    includeCatchAll: z.boolean().optional().default(true),
    variants: z
      .array(variantInputSchema)
      .min(2, 'At least 2 variants are required for an A/B experiment.')
      .max(5, 'Maximum 5 variants are supported per experiment.'),
  })
  .strict()
  .superRefine((data, ctx) => validateVariantsCollection(data.variants, ctx));

export const updateExperimentSchema = z
  .object({
    name: z.string().trim().min(1).max(150).optional(),
    description: z.string().trim().max(500).nullable().optional(),
    testType: z.enum(EXPERIMENT_TEST_TYPES).optional(),
    winningMetric: z.enum(EXPERIMENT_METRICS).optional(),
    selectionMode: z.enum(WINNER_SELECTION_MODES).optional(),
    minSampleSize: z.coerce.number().int().min(10).max(100000).optional(),
    minObservationHours: z.coerce.number().int().min(1).max(720).optional(),
    includeCatchAll: z.boolean().optional(),
    expectedVersion: z.coerce.number().int().min(1).optional(),
    variants: z.array(variantInputSchema).min(2).max(5).optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.variants) validateVariantsCollection(data.variants, ctx);
  });

export const selectWinnerSchema = z
  .object({
    mode: z.enum(WINNER_SELECTION_MODES).optional(),
    variantId: z.string().uuid('Invalid variant ID.').optional(),
    notes: z.string().trim().max(500).nullable().optional(),
  })
  .strict();
