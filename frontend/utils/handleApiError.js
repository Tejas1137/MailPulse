export function extractApiErrorMessage(error) {
  if (!error) return 'An unexpected error occurred.';

  if (error.response?.data) {
    const data = error.response.data;
    if (typeof data.message === 'string') return data.message;
    if (Array.isArray(data.message) && data.message.length > 0) {
      return data.message.join(', ');
    }
    if (data.error?.message) return data.error.message;
    if (typeof data.status === 'string' && data.status !== 'ok') {
      return `Service status: ${data.status}`;
    }
  }

  if (error.code === 'ECONNABORTED') {
    return 'Request timed out. Please check your connection and try again.';
  }

  if (error.code === 'ERR_NETWORK' || error.message === 'Network Error') {
    return 'Unable to reach the server. Please check your connection and try again.';
  }

  return error.message || 'An unexpected error occurred.';
}

/**
 * Extracts field-level Zod validation errors returned by the backend in `data.errors[]`.
 * Returns an array of `{ field, message }` objects safe to display on form inputs.
 */
export function extractFieldErrors(error) {
  const errors = error?.data?.errors || error?.response?.data?.errors;
  if (!Array.isArray(errors)) {
    return [];
  }

  return errors
    .filter(
      (item) =>
        item &&
        typeof item === 'object' &&
        typeof item.field === 'string' &&
        item.field.length > 0 &&
        typeof item.message === 'string' &&
        item.message.length > 0,
    )
    .map((item) => ({ field: item.field, message: item.message }));
}

/**
 * Applies backend field validation errors to an Ant Design Form instance.
 * Only maps fields that exist in `allowedFields` to avoid stray warnings.
 */
export function applyFieldErrorsToForm(form, error, allowedFields = []) {
  const fieldErrors = extractFieldErrors(error);
  if (!form || fieldErrors.length === 0) {
    return [];
  }

  const allowedSet = new Set(allowedFields);
  const grouped = new Map();
  const unmapped = [];

  for (const item of fieldErrors) {
    if (allowedSet.size > 0 && !allowedSet.has(item.field)) {
      unmapped.push(item);
      continue;
    }
    if (!grouped.has(item.field)) {
      grouped.set(item.field, []);
    }
    grouped.get(item.field).push(item.message);
  }

  if (grouped.size > 0) {
    form.setFields(
      Array.from(grouped.entries()).map(([name, messages]) => ({
        name,
        errors: messages,
      })),
    );
  }

  return unmapped;
}

/**
 * Converts normalized API errors into safe, user-facing messages without exposing
 * stack traces, database internals, or internal server configuration errors.
 */
export function getUserFriendlyErrorMessage(error, fallbackMessage) {
  const status = error?.status || error?.response?.status || null;
  const serverMessage =
    typeof error?.data?.message === 'string'
      ? error.data.message
      : typeof error?.message === 'string'
        ? error.message
        : '';

  if (status === 429) {
    return 'Too many attempts. Please wait a moment and try again.';
  }

  if (status >= 500) {
    return 'We could not complete your request right now. Please try again shortly.';
  }

  if (error?.code === 'ECONNABORTED') {
    return 'The request timed out. Please check your connection and try again.';
  }

  if (error?.code === 'ERR_NETWORK') {
    return 'Unable to connect to the server. Please check your internet connection and try again.';
  }

  if (status === 404) {
    return serverMessage || fallbackMessage || 'The requested resource was not found.';
  }

  if (status === 413) {
    return (
      serverMessage ||
      'This request is too large to process. Please reduce the content size and try again.'
    );
  }

  if (status === 400 || status === 403 || status === 409) {
    return serverMessage || fallbackMessage || 'Your request could not be completed.';
  }

  return fallbackMessage || serverMessage || 'An unexpected error occurred. Please try again.';
}
