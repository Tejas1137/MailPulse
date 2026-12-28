import { z } from 'zod';

/**
 * Matches backend `strongPassword` validation in `backend/src/modules/auth/auth.schemas.js`:
 * - 8 to 128 characters
 * - At least one lowercase letter
 * - At least one uppercase letter
 * - At least one number
 * - At least one special character
 */
export const strongPasswordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters long.')
  .max(128, 'Password must be at most 128 characters long.')
  .regex(/[a-z]/, 'Password must include at least one lowercase letter.')
  .regex(/[A-Z]/, 'Password must include at least one uppercase letter.')
  .regex(/[0-9]/, 'Password must include at least one number.')
  .regex(/[^A-Za-z0-9]/, 'Password must include at least one special character.');

export function getAntdPasswordRules() {
  return [
    { required: true, message: 'Password is required.' },
    {
      validator: async (_, value) => {
        if (!value) {
          return Promise.resolve();
        }
        const result = strongPasswordSchema.safeParse(value);
        if (!result.success) {
          return Promise.reject(new Error(result.error.issues[0].message));
        }
        return Promise.resolve();
      },
    },
  ];
}

export function getConfirmPasswordRules(getFieldValue, fieldName = 'password') {
  return [
    { required: true, message: 'Please confirm your password.' },
    {
      validator: async (_, value) => {
        if (!value || getFieldValue(fieldName) === value) {
          return Promise.resolve();
        }
        return Promise.reject(new Error('Passwords do not match.'));
      },
    },
  ];
}

export const nameFieldRules = (label, maxLength = 100) => [
  { required: true, whitespace: true, message: `${label} is required.` },
  { max: maxLength, message: `${label} must be at most ${maxLength} characters long.` },
];
