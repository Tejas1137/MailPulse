const MERGE_VAR_REGEX = /\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g;

const HTML_ESCAPE_MAP = Object.freeze({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
});

export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => HTML_ESCAPE_MAP[ch]);
}

function buildContactMergeMap(contact = {}) {
  return {
    first_name: contact.firstName || '',
    last_name: contact.lastName || '',
    email: contact.email || '',
    company: contact.company || '',
    country: contact.country || '',
    state: contact.state || '',
    city: contact.city || '',
    job_title: contact.jobTitle || '',
  };
}

/**
 * Safely renders merge variables into HTML email bodies.
 * Escapes all contact-supplied values to prevent HTML/XSS injection.
 * Unknown variables resolve to empty string — never evaluates expressions or JS.
 */
export function personalizeHtml(html, contact = {}) {
  if (typeof html !== 'string') return '';
  const values = buildContactMergeMap(contact);
  return html.replace(MERGE_VAR_REGEX, (_match, rawKey) => {
    const key = String(rawKey || '').toLowerCase();
    if (!Object.prototype.hasOwnProperty.call(values, key)) {
      return '';
    }
    return escapeHtml(values[key]);
  });
}

/**
 * Safely renders merge variables into plain-text email bodies / subjects.
 * Strips CR/LF from header-bound strings when `singleLine` is true.
 */
export function personalizeText(text, contact = {}, { singleLine = false } = {}) {
  if (typeof text !== 'string') return '';
  const values = buildContactMergeMap(contact);
  const rendered = text.replace(MERGE_VAR_REGEX, (_match, rawKey) => {
    const key = String(rawKey || '').toLowerCase();
    if (!Object.prototype.hasOwnProperty.call(values, key)) {
      return '';
    }
    return String(values[key] ?? '');
  });
  return singleLine ? rendered.replace(/[\r\n]+/g, ' ').trim() : rendered;
}
