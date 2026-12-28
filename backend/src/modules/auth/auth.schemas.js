import { z } from 'zod';
import { DEFAULT_TIMEZONE } from './auth.constants';

function isValidTimeZone(value) {
  try {
    new Intl.DateTimeFormat(undefined, { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

const normalizedEmail = z
  .string({ required_error: 'Email is required.' })
  .trim()
  .toLowerCase()
  .email('Enter a valid email address.')
  .max(255, 'Email address is too long.');

const strongPassword = z
  .string({ required_error: 'Password is required.' })
  .min(8, 'Password must be at least 8 characters long.')
  .max(128, 'Password must be at most 128 characters long.')
  .regex(/[a-z]/, 'Password must include at least one lowercase letter.')
  .regex(/[A-Z]/, 'Password must include at least one uppercase letter.')
  .regex(/[0-9]/, 'Password must include at least one number.')
  .regex(/[^A-Za-z0-9]/, 'Password must include at least one special character.');

const timezoneSchema = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .refine(isValidTimeZone, 'Invalid IANA timezone identifier.')
  .optional()
  .default(DEFAULT_TIMEZONE);

export const registerSchema = z
  .object({
    organizationName: z
      .string({ required_error: 'Organization name is required.' })
      .trim()
      .min(2, 'Organization name must be at least 2 characters long.')
      .max(150, 'Organization name must be at most 150 characters long.'),
    firstName: z
      .string({ required_error: 'First name is required.' })
      .trim()
      .min(1, 'First name is required.')
      .max(100, 'First name must be at most 100 characters long.'),
    lastName: z
      .string({ required_error: 'Last name is required.' })
      .trim()
      .min(1, 'Last name is required.')
      .max(100, 'Last name must be at most 100 characters long.'),
    email: normalizedEmail,
    password: strongPassword,
    timezone: timezoneSchema,
  })
  .strict();

export const loginSchema = z
  .object({
    email: normalizedEmail,
    password: z
      .string({ required_error: 'Password is required.' })
      .min(1, 'Password is required.')
      .max(128, 'Password is too long.'),
    organizationId: z.string().uuid('Invalid organization ID format.').optional(),
  })
  .strict();

export const sessionIdParamSchema = z.string().uuid('Invalid session ID format.');

export const emailVerificationRequestSchema = z
  .object({
    email: normalizedEmail,
  })
  .strict();

export const emailVerificationConfirmSchema = z
  .object({
    token: z
      .string({ required_error: 'Verification token is required.' })
      .trim()
      .min(1, 'Verification token is required.')
      .max(255, 'Invalid verification token format.'),
  })
  .strict();

export const passwordResetRequestSchema = z
  .object({
    email: normalizedEmail,
  })
  .strict();

export const passwordResetConfirmSchema = z
  .object({
    token: z
      .string({ required_error: 'Reset token is required.' })
      .trim()
      .min(1, 'Reset token is required.')
      .max(255, 'Invalid reset token format.'),
    password: strongPassword,
  })
  .strict();

export { normalizedEmail, strongPassword };
