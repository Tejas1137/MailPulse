export const AUTH_COOKIE_PATH = '/api/v1/auth';
export const MAX_FAILED_LOGIN_ATTEMPTS = 5;
export const LOCKOUT_DURATION_MINUTES = 15;
export const DEFAULT_TIMEZONE = 'UTC';
export const REFRESH_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43,}$/;

export const SESSION_REVOKE_REASONS = Object.freeze({
  LOGOUT: 'LOGOUT',
  LOGOUT_ALL: 'LOGOUT_ALL',
  USER_REVOKED: 'USER_REVOKED',
  TOKEN_ROTATED: 'TOKEN_ROTATED',
  TOKEN_REUSE_DETECTED: 'TOKEN_REUSE_DETECTED',
  EXPIRED: 'EXPIRED',
});

const DURATION_MULTIPLIERS = Object.freeze({
  s: 1000,
  m: 60 * 1000,
  h: 60 * 60 * 1000,
  d: 24 * 60 * 60 * 1000,
});

/**
 * Parses a duration string such as "15m", "1h", "7d", or "30s" into milliseconds.
 * Throws a clear configuration error if the format is invalid.
 */
export function parseDurationToMs(value, label = 'duration') {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    return value * 1000;
  }

  if (typeof value !== 'string') {
    throw new Error(`Invalid ${label} configuration.`);
  }

  const match = value.trim().match(/^(\d+)([smhd])$/i);
  if (!match) {
    throw new Error(
      `Invalid ${label} format. Use a positive integer followed by s, m, h, or d.`,
    );
  }

  const amount = parseInt(match[1], 10);
  const unit = match[2].toLowerCase();

  if (amount <= 0) {
    throw new Error(`Invalid ${label}: value must be greater than zero.`);
  }

  return amount * DURATION_MULTIPLIERS[unit];
}
