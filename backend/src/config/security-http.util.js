import net from 'node:net';

export const ALLOWED_CORS_HEADERS = Object.freeze([
  'Content-Type',
  'Authorization',
  'X-Requested-With',
  'X-Platform-CSRF',
  'X-API-Key',
  'Idempotency-Key',
]);

const SAFE_NAMED_TRUST_PROXIES = new Set(['loopback', 'linklocal', 'uniquelocal']);
const MAX_TRUST_PROXY_HOPS = 10;

const PLACEHOLDER_SECRET_PATTERN =
  /replace_with_|change_me_|changeme|your[_-]?secret|example[_-]?secret|placeholder|dev[_-]?secret|test[_-]?secret|todo/i;

export function parseEnvBoolean(value) {
  if (value === undefined || value === null) {
    return undefined;
  }
  if (typeof value === 'boolean') {
    return value;
  }
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    if (normalized === '') return undefined;
    if (normalized === 'true' || normalized === '1') return true;
    if (normalized === 'false' || normalized === '0') return false;
  }
  return undefined;
}

export function isWeakOrPlaceholderSecret(value) {
  const trimmed = String(value || '').trim();
  if (!trimmed) return true;
  if (PLACEHOLDER_SECRET_PATTERN.test(trimmed)) return true;
  // Reject trivial repeated-character or ultra-low-entropy secrets (e.g. "aaaa...").
  if (new Set(trimmed.toLowerCase()).size < 6) return true;
  return false;
}

export function isLoopbackHost(host) {
  const normalized = String(host || '')
    .trim()
    .toLowerCase()
    .replace(/^\[|\]$/g, '');
  return normalized === 'localhost' || normalized === '127.0.0.1' || normalized === '::1';
}

function validateProductionOrigin(entry) {
  if (entry.includes('*')) {
    throw new Error('Wildcard CORS origins are forbidden in production.');
  }
  if (entry.endsWith('/')) {
    throw new Error(`Invalid production CORS origin "${entry}": trailing slashes are not allowed.`);
  }
  let parsed;
  try {
    parsed = new URL(entry);
  } catch {
    throw new Error(`Invalid production CORS origin "${entry}": must be a valid URL origin.`);
  }
  if (parsed.protocol !== 'https:') {
    throw new Error(`Invalid production CORS origin "${entry}": must use https://.`);
  }
  if (parsed.username || parsed.password) {
    throw new Error(`Invalid production CORS origin "${entry}": embedded credentials are not allowed.`);
  }
  if (parsed.pathname !== '/' || parsed.search || parsed.hash) {
    throw new Error(`Invalid production CORS origin "${entry}": paths, query strings, and fragments are not allowed.`);
  }
  return parsed.origin;
}

/**
 * Resolves allowed CORS origins strictly from FRONTEND_URL.
 * Fails closed in production on missing, empty, wildcard, non-HTTPS, or malformed origins.
 */
export function resolveCorsOrigins(rawFrontendUrl, nodeEnv = process.env.NODE_ENV || 'development') {
  const isProduction = nodeEnv === 'production';

  if (rawFrontendUrl === undefined || rawFrontendUrl === null || String(rawFrontendUrl).trim() === '') {
    if (isProduction) {
      throw new Error('FRONTEND_URL is required in production and cannot default to localhost.');
    }
    return ['http://localhost:3000'];
  }

  const entries = String(rawFrontendUrl)
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  if (entries.length === 0) {
    if (isProduction) {
      throw new Error('FRONTEND_URL must include at least one valid HTTPS origin in production.');
    }
    return ['http://localhost:3000'];
  }

  if (isProduction) {
    return entries.map((entry) => validateProductionOrigin(entry));
  }

  // Development / test: preserve local URLs, strip wildcard entries when credentials: true.
  const nonWildcard = entries.filter((origin) => !origin.includes('*'));
  return nonWildcard.map((origin) => origin.replace(/\/+$/, ''));
}

/**
 * Matches exact Swagger documentation paths so docsHelmet never relaxes CSP elsewhere.
 */
export function isSwaggerPath(reqPath) {
  const path = String(reqPath || '');
  return (
    path === '/api/docs' ||
    path.startsWith('/api/docs/') ||
    path === '/api/docs-json' ||
    path === '/api/docs-yaml'
  );
}

/**
 * Evaluates whether Swagger docs are enabled.
 * Matches Zod boolean parsing ('true'|'1' => true, 'false'|'0' => false).
 * Defaults ON only for development and test; OFF for production and unknown NODE_ENV values.
 */
export function isSwaggerEnabled(
  nodeEnv = process.env.NODE_ENV || 'development',
  enableFlag = process.env.ENABLE_SWAGGER,
) {
  const normalizedEnv = String(nodeEnv || '').trim().toLowerCase();
  const parsedFlag = parseEnvBoolean(enableFlag);

  if (parsedFlag !== undefined) {
    return parsedFlag;
  }

  return normalizedEnv === 'development' || normalizedEnv === 'test';
}

function isValidIpOrCidr(entry) {
  if (SAFE_NAMED_TRUST_PROXIES.has(entry.toLowerCase())) {
    return true;
  }
  const slashIdx = entry.indexOf('/');
  if (slashIdx === -1) {
    return net.isIP(entry) !== 0;
  }
  if (entry.indexOf('/', slashIdx + 1) !== -1) {
    return false;
  }
  const ip = entry.slice(0, slashIdx);
  const prefixRaw = entry.slice(slashIdx + 1);
  if (!/^\d+$/.test(prefixRaw)) {
    return false;
  }
  const prefix = Number(prefixRaw);
  const version = net.isIP(ip);
  if (version === 4) {
    return prefix >= 0 && prefix <= 32;
  }
  if (version === 6) {
    return prefix >= 0 && prefix <= 128;
  }
  return false;
}

/**
 * Resolves Express `trust proxy` configuration safely.
 * - Defaults to `false` (never trust spoofed X-Forwarded-For headers directly).
 * - Rejects unbounded boolean `true`.
 * - Accepts exact hop count (0..10) or explicit IP/CIDR/named preset list.
 */
export function resolveTrustProxy(rawTrustProxy) {
  if (rawTrustProxy === undefined || rawTrustProxy === null) {
    return false;
  }
  const trimmed = String(rawTrustProxy).trim();
  if (trimmed === '' || trimmed.toLowerCase() === 'false') {
    return false;
  }
  if (trimmed.toLowerCase() === 'true') {
    throw new Error(
      'TRUST_PROXY must not be set to unbounded "true"; specify an exact hop count (0-10) or trusted proxy IP/CIDR list.',
    );
  }
  if (/^\d+$/.test(trimmed)) {
    const hops = Number(trimmed);
    if (!Number.isInteger(hops) || hops < 0 || hops > MAX_TRUST_PROXY_HOPS) {
      throw new Error(`TRUST_PROXY hop count must be an integer between 0 and ${MAX_TRUST_PROXY_HOPS}.`);
    }
    return hops === 0 ? false : hops;
  }

  const entries = trimmed
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);

  if (entries.length === 0) {
    return false;
  }

  for (const entry of entries) {
    if (!isValidIpOrCidr(entry)) {
      throw new Error(
        `Invalid TRUST_PROXY entry "${entry}". Use false, a hop count (0-${MAX_TRUST_PROXY_HOPS}), loopback/linklocal/uniquelocal, or valid IP/CIDR.`,
      );
    }
  }

  return entries.length === 1 ? entries[0] : entries;
}
