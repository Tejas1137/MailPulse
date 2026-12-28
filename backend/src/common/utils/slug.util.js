const DEFAULT_FALLBACK_SLUG = 'organization';
const MAX_SLUG_LENGTH = 100;

/**
 * Converts an organization name into a clean, URL-friendly lowercase slug.
 * Database uniqueness and collision retries are intentionally handled elsewhere.
 */
export function generateSlug(value) {
  if (typeof value !== 'string') {
    return DEFAULT_FALLBACK_SLUG;
  }

  const normalized = value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');

  if (!normalized) {
    return DEFAULT_FALLBACK_SLUG;
  }

  const truncated = normalized
    .slice(0, MAX_SLUG_LENGTH)
    .replace(/-+$/g, '');

  return truncated || DEFAULT_FALLBACK_SLUG;
}
