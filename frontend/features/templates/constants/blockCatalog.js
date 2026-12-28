export const TEMPLATE_LIMITS = Object.freeze({
  SCHEMA_VERSION: 1,
  MAX_DESIGN_JSON_BYTES: 512 * 1024,
  MAX_SECTIONS: 20,
  MAX_COLUMNS_PER_SECTION: 4,
  MAX_BLOCKS_PER_COLUMN: 30,
  MAX_TOTAL_BLOCKS: 100,
  MAX_CUSTOM_HTML_CHARS: 32768,
  MAX_SOCIAL_LINKS: 10,
  MAX_HISTORY_STATES: 50,
});

export const BLOCK_TYPES = Object.freeze([
  {
    type: 'heading',
    label: 'Heading',
    description: 'Section title or headline',
    iconKey: 'FontSizeOutlined',
  },
  {
    type: 'text',
    label: 'Text',
    description: 'Paragraph body copy',
    iconKey: 'AlignLeftOutlined',
  },
  {
    type: 'image',
    label: 'Image',
    description: 'Responsive image from URL',
    iconKey: 'PictureOutlined',
  },
  {
    type: 'button',
    label: 'Button',
    description: 'Call-to-action link button',
    iconKey: 'BorderOutlined',
  },
  {
    type: 'divider',
    label: 'Divider',
    description: 'Horizontal separator line',
    iconKey: 'MinusOutlined',
  },
  {
    type: 'spacer',
    label: 'Spacer',
    description: 'Vertical whitespace gap',
    iconKey: 'ColumnHeightOutlined',
  },
  {
    type: 'social',
    label: 'Social Links',
    description: 'Social profile links row',
    iconKey: 'ShareAltOutlined',
  },
  {
    type: 'html',
    label: 'Custom HTML',
    description: 'Sanitized email HTML snippet',
    iconKey: 'CodeOutlined',
  },
]);

export const SECTION_PRESETS = Object.freeze([
  { key: '1-col', label: '1 Column', role: 'body', widths: ['100%'] },
  { key: '2-col', label: '2 Columns', role: 'body', widths: ['50%', '50%'] },
  { key: '3-col', label: '3 Columns', role: 'body', widths: ['33%', '34%', '33%'] },
]);

export const SECTION_ROLE_OPTIONS = Object.freeze([
  { label: 'Header', value: 'header' },
  { label: 'Body', value: 'body' },
  { label: 'Footer', value: 'footer' },
]);

export const ALIGN_OPTIONS = Object.freeze([
  { label: 'Left', value: 'left' },
  { label: 'Center', value: 'center' },
  { label: 'Right', value: 'right' },
]);

export const VERTICAL_ALIGN_OPTIONS = Object.freeze([
  { label: 'Top', value: 'top' },
  { label: 'Middle', value: 'middle' },
  { label: 'Bottom', value: 'bottom' },
]);

export const HEADING_LEVEL_OPTIONS = Object.freeze([
  { label: 'H1', value: 'h1' },
  { label: 'H2', value: 'h2' },
  { label: 'H3', value: 'h3' },
]);

export const FONT_WEIGHT_OPTIONS = Object.freeze([
  { label: 'Regular (400)', value: '400' },
  { label: 'Medium (500)', value: '500' },
  { label: 'Semibold (600)', value: '600' },
  { label: 'Bold (700)', value: '700' },
  { label: 'Extra Bold (800)', value: '800' },
]);

export const BORDER_STYLE_OPTIONS = Object.freeze([
  { label: 'Solid', value: 'solid' },
  { label: 'Dashed', value: 'dashed' },
  { label: 'Dotted', value: 'dotted' },
]);

export const SOCIAL_NETWORK_OPTIONS = Object.freeze([
  { label: 'Facebook', value: 'facebook' },
  { label: 'X', value: 'x' },
  { label: 'Twitter', value: 'twitter' },
  { label: 'LinkedIn', value: 'linkedin' },
  { label: 'Instagram', value: 'instagram' },
  { label: 'YouTube', value: 'youtube' },
  { label: 'GitHub', value: 'github' },
  { label: 'Website', value: 'web' },
]);

export const FONT_FAMILY_OPTIONS = Object.freeze([
  { label: 'Arial / Helvetica', value: 'Arial, Helvetica, sans-serif' },
  { label: 'Verdana / Geneva', value: 'Verdana, Geneva, sans-serif' },
  { label: 'Georgia / Serif', value: 'Georgia, serif' },
  { label: 'Tahoma / Sans', value: 'Tahoma, Geneva, sans-serif' },
  { label: 'Trebuchet MS', value: "'Trebuchet MS', Helvetica, sans-serif" },
  { label: 'Courier New / Mono', value: "'Courier New', Courier, monospace" },
]);

export const TEMPLATE_STATUS_EDIT_OPTIONS = Object.freeze([
  { label: 'Draft', value: 'DRAFT' },
  { label: 'Published', value: 'PUBLISHED' },
  { label: 'Archived', value: 'ARCHIVED' },
]);
