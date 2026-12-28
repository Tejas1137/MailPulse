import sanitizeHtml from 'sanitize-html';

const ALLOWED_EMAIL_TAGS = [
  'a',
  'p',
  'div',
  'span',
  'br',
  'hr',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'strong',
  'b',
  'em',
  'i',
  'u',
  's',
  'small',
  'sub',
  'sup',
  'ul',
  'ol',
  'li',
  'blockquote',
  'table',
  'thead',
  'tbody',
  'tfoot',
  'tr',
  'td',
  'th',
  'img',
  'center',
  'code',
  'pre',
];

const SAFE_CSS_VALUE = /^(?!.*(?:expression|javascript|vbscript|url\s*\(\s*['"]?\s*(?:javascript|vbscript|data):)).*$/i;
const SAFE_COLOR = /^(?:#[0-9a-fA-F]{3,8}|transparent|inherit|currentColor|rgb\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\))$/;
const SAFE_LENGTH = /^(?:0|\d+(?:\.\d+)?(?:px|%|em|rem)|auto)(?:\s+(?:0|\d+(?:\.\d+)?(?:px|%|em|rem)|auto)){0,3}$/;
const SAFE_ALIGN = /^(?:left|center|right|justify)$/i;
const SAFE_VALIGN = /^(?:top|middle|bottom)$/i;
const SAFE_FONT_WEIGHT = /^(?:normal|bold|bolder|lighter|[1-9]00)$/i;
const SAFE_DECORATION = /^(?:none|underline|line-through)$/i;
const SAFE_BORDER = /^(?:none|0|\d+(?:\.\d+)?px\s+(?:solid|dashed|dotted)\s+(?:#[0-9a-fA-F]{3,8}|[a-zA-Z]+))$/i;
const SAFE_DISPLAY = /^(?:block|inline|inline-block|table|table-cell|table-row|none)$/i;

const ALLOWED_STYLES = {
  '*': {
    color: [SAFE_COLOR],
    'background-color': [SAFE_COLOR],
    'font-size': [SAFE_LENGTH],
    'font-family': [SAFE_CSS_VALUE],
    'font-weight': [SAFE_FONT_WEIGHT],
    'font-style': [/^(?:normal|italic)$/i],
    'line-height': [/^(?:\d+(?:\.\d+)?(?:px|%|em|rem)?)$/i],
    'letter-spacing': [SAFE_LENGTH],
    'text-align': [SAFE_ALIGN],
    'text-decoration': [SAFE_DECORATION],
    'vertical-align': [SAFE_VALIGN],
    padding: [SAFE_LENGTH],
    'padding-top': [SAFE_LENGTH],
    'padding-right': [SAFE_LENGTH],
    'padding-bottom': [SAFE_LENGTH],
    'padding-left': [SAFE_LENGTH],
    margin: [SAFE_LENGTH],
    'margin-top': [SAFE_LENGTH],
    'margin-right': [SAFE_LENGTH],
    'margin-bottom': [SAFE_LENGTH],
    'margin-left': [SAFE_LENGTH],
    border: [SAFE_BORDER],
    'border-top': [SAFE_BORDER],
    'border-right': [SAFE_BORDER],
    'border-bottom': [SAFE_BORDER],
    'border-left': [SAFE_BORDER],
    'border-radius': [SAFE_LENGTH],
    'border-collapse': [/^(?:collapse|separate)$/i],
    width: [SAFE_LENGTH],
    'max-width': [SAFE_LENGTH],
    height: [SAFE_LENGTH],
    display: [SAFE_DISPLAY],
  },
};

const XML_ESCAPE_MAP = Object.freeze({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
});

export function escapeXml(value) {
  if (value === null || value === undefined) {
    return '';
  }
  return String(value).replace(/[&<>"']/g, (char) => XML_ESCAPE_MAP[char]);
}

export function isSafeUrl(value, { allowMailto = false } = {}) {
  if (typeof value !== 'string') {
    return false;
  }

  const trimmed = value.trim();
  if (!trimmed) {
    return false;
  }

  try {
    const parsed = new URL(trimmed);
    const allowed = allowMailto ? ['http:', 'https:', 'mailto:'] : ['http:', 'https:'];
    return allowed.includes(parsed.protocol);
  } catch {
    return false;
  }
}

/**
 * Sanitizes user-authored custom HTML blocks before MJML compilation.
 * Blocks scripts, iframes, embeds, forms, style tags, event handlers, and
 * unsafe URL schemes while preserving safe email table and inline-style markup.
 */
export function sanitizeCustomHtml(rawHtml) {
  if (typeof rawHtml !== 'string' || rawHtml.length === 0) {
    return '';
  }

  return sanitizeHtml(rawHtml, {
    allowedTags: ALLOWED_EMAIL_TAGS,
    allowedAttributes: {
      a: ['href', 'target', 'rel', 'title', 'style'],
      img: ['src', 'alt', 'width', 'height', 'border', 'style'],
      table: ['width', 'cellpadding', 'cellspacing', 'border', 'align', 'bgcolor', 'role', 'style'],
      thead: ['align', 'valign', 'style'],
      tbody: ['align', 'valign', 'style'],
      tfoot: ['align', 'valign', 'style'],
      tr: ['align', 'valign', 'bgcolor', 'style'],
      td: ['width', 'height', 'align', 'valign', 'colspan', 'rowspan', 'bgcolor', 'style'],
      th: ['width', 'height', 'align', 'valign', 'colspan', 'rowspan', 'bgcolor', 'style'],
      '*': ['style', 'align', 'class'],
    },
    allowedStyles: ALLOWED_STYLES,
    allowedSchemes: ['http', 'https', 'mailto'],
    allowedSchemesByTag: {
      img: ['http', 'https'],
      a: ['http', 'https', 'mailto'],
    },
    allowedSchemesAppliedToAttributes: ['href', 'src'],
    allowProtocolRelative: false,
    disallowedTagsMode: 'discard',
    nonTextTags: ['script', 'style', 'textarea', 'option', 'noscript', 'iframe', 'object', 'embed'],
    transformTags: {
      a: (tagName, attribs) => {
        const nextAttribs = { ...attribs };
        if (nextAttribs.href && !isSafeUrl(nextAttribs.href, { allowMailto: true })) {
          delete nextAttribs.href;
        }
        if (nextAttribs.target === '_blank') {
          nextAttribs.rel = 'noopener noreferrer';
        }
        return { tagName, attribs: nextAttribs };
      },
      img: (tagName, attribs) => {
        const nextAttribs = { ...attribs };
        if (!nextAttribs.src || !isSafeUrl(nextAttribs.src, { allowMailto: false })) {
          return { tagName: 'span', attribs: {} };
        }
        return { tagName, attribs: nextAttribs };
      },
    },
  });
}
