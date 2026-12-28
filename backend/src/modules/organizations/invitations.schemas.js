import { z } from 'zod';
import { normalizedEmail, strongPassword } from '../auth/auth.schemas';

export const uuidParamSchema = z.string().uuid('Invalid identifier format.');

export const createInvitationSchema = z
  .object({
    email: normalizedEmail,
    roleId: z.string({ required_error: 'Role ID is required.' }).uuid('Invalid role ID format.'),
  })
  .strict();

export const acceptInvitationSchema = z
  .object({
    token: z
      .string({ required_error: 'Invitation token is required.' })
      .trim()
      .min(1, 'Invitation token is required.')
      .max(255, 'Invalid invitation token format.'),
    firstName: z
      .string()
      .trim()
      .min(1, 'First name cannot be empty.')
      .max(100, 'First name must be at most 100 characters long.')
      .optional(),
    lastName: z
      .string()
      .trim()
      .min(1, 'Last name cannot be empty.')
      .max(100, 'Last name must be at most 100 characters long.')
      .optional(),
    password: strongPassword.optional(),
  })
  .strict();
