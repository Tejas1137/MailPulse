import { BadRequestException, Injectable, UnprocessableEntityException } from '@nestjs/common';
import mjml2html from 'mjml';
import { designJsonSchema, SUPPORTED_SCHEMA_VERSION } from '../templates.schemas';
import { escapeXml, sanitizeCustomHtml } from './html-sanitizer.util';

const NETWORK_LABELS = Object.freeze({
  facebook: 'Facebook',
  x: 'X',
  twitter: 'Twitter',
  linkedin: 'LinkedIn',
  instagram: 'Instagram',
  youtube: 'YouTube',
  github: 'GitHub',
  web: 'Website',
});

function renderBlockToMjml(block) {
  switch (block.type) {
    case 'heading':
      return `<mj-text color="${escapeXml(block.color)}" font-size="${escapeXml(block.fontSize)}" font-weight="${escapeXml(block.fontWeight)}" align="${escapeXml(block.align)}" padding="${escapeXml(block.padding)}" line-height="1.3">${escapeXml(block.text)}</mj-text>`;

    case 'text': {
      const htmlContent = escapeXml(block.content).replace(/\r?\n/g, '<br />');
      return `<mj-text color="${escapeXml(block.color)}" font-size="${escapeXml(block.fontSize)}" line-height="${escapeXml(block.lineHeight)}" align="${escapeXml(block.align)}" padding="${escapeXml(block.padding)}">${htmlContent}</mj-text>`;
    }

    case 'image': {
      const attrs = [
        `src="${escapeXml(block.src)}"`,
        `alt="${escapeXml(block.alt)}"`,
        `align="${escapeXml(block.align)}"`,
        `border-radius="${escapeXml(block.borderRadius)}"`,
        `padding="${escapeXml(block.padding)}"`,
      ];
      if (block.width) attrs.push(`width="${escapeXml(block.width)}"`);
      if (block.href) attrs.push(`href="${escapeXml(block.href)}"`);
      return `<mj-image ${attrs.join(' ')} />`;
    }

    case 'button':
      return `<mj-button href="${escapeXml(block.href)}" background-color="${escapeXml(block.backgroundColor)}" color="${escapeXml(block.color)}" border-radius="${escapeXml(block.borderRadius)}" font-size="${escapeXml(block.fontSize)}" align="${escapeXml(block.align)}" inner-padding="${escapeXml(block.innerPadding)}" padding="${escapeXml(block.padding)}">${escapeXml(block.label)}</mj-button>`;

    case 'divider':
      return `<mj-divider border-color="${escapeXml(block.color)}" border-width="${escapeXml(block.borderWidth)}" border-style="${escapeXml(block.borderStyle)}" width="${escapeXml(block.width)}" padding="${escapeXml(block.padding)}" />`;

    case 'spacer':
      return `<mj-spacer height="${escapeXml(block.height)}" />`;

    case 'social': {
      const elements = block.links
        .map((link) => {
          const networkName = link.network === 'x' ? 'twitter' : link.network;
          const label = link.label || NETWORK_LABELS[link.network] || link.network;
          return `<mj-social-element name="${escapeXml(networkName)}" href="${escapeXml(link.url)}">${escapeXml(label)}</mj-social-element>`;
        })
        .join('\n          ');
      return `<mj-social font-size="13px" icon-size="${escapeXml(block.iconSize)}" mode="horizontal" align="${escapeXml(block.align)}" padding="${escapeXml(block.padding)}">\n          ${elements}\n        </mj-social>`;
    }

    case 'html': {
      const safeHtml = sanitizeCustomHtml(block.content);
      return `<mj-raw>${safeHtml}</mj-raw>`;
    }

    default:
      throw new BadRequestException(`Unsupported email block type.`);
  }
}

function renderColumnToMjml(column) {
  const attrs = [];
  if (column.width) attrs.push(`width="${escapeXml(column.width)}"`);
  if (column.backgroundColor) attrs.push(`background-color="${escapeXml(column.backgroundColor)}"`);
  if (column.padding) attrs.push(`padding="${escapeXml(column.padding)}"`);
  if (column.verticalAlign) attrs.push(`vertical-align="${escapeXml(column.verticalAlign)}"`);

  const blocksMjml = column.blocks.map(renderBlockToMjml).join('\n        ');
  return `<mj-column ${attrs.join(' ')}>\n        ${blocksMjml}\n      </mj-column>`;
}

function renderSectionToMjml(section) {
  const columnsMjml = section.columns.map(renderColumnToMjml).join('\n      ');
  return `<mj-section background-color="${escapeXml(section.backgroundColor)}" padding="${escapeXml(section.padding)}">\n      ${columnsMjml}\n    </mj-section>`;
}

function extractPlainText(design, subject) {
  const lines = [];
  if (subject) {
    lines.push(subject, '');
  }

  for (const section of design.sections) {
    for (const column of section.columns) {
      for (const block of column.blocks) {
        if (block.type === 'heading' && block.text) {
          lines.push(block.text, '');
        } else if (block.type === 'text' && block.content) {
          lines.push(block.content, '');
        } else if (block.type === 'button' && block.label && block.href) {
          lines.push(`${block.label}: ${block.href}`, '');
        } else if (block.type === 'image' && block.alt) {
          lines.push(block.href ? `${block.alt}: ${block.href}` : block.alt, '');
        } else if (block.type === 'social') {
          lines.push(
            block.links.map((l) => `${l.label || NETWORK_LABELS[l.network] || l.network}: ${l.url}`).join(' | '),
            '',
          );
        } else if (block.type === 'html' && block.content) {
          const safeText = sanitizeCustomHtml(block.content)
            .replace(/<[^>]+>/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();
          if (safeText) lines.push(safeText, '');
        }
      }
    }
  }

  return lines.join('\n').trim();
}

@Injectable()
export class MjmlCompilerService {
  /**
   * Builds MJML markup from an already-validated design JSON tree.
   */
  buildMjml(design, { subject, previewText } = {}) {
    const styles = design.globalStyles;
    const headParts = [
      `<mj-attributes><mj-all font-family="${escapeXml(styles.fontFamily)}" color="${escapeXml(styles.textColor)}" /></mj-attributes>`,
      `<mj-style inline="inline">a { color: ${escapeXml(styles.linkColor)}; }</mj-style>`,
    ];

    if (subject) {
      headParts.push(`<mj-title>${escapeXml(subject)}</mj-title>`);
    }
    if (previewText) {
      headParts.push(`<mj-preview>${escapeXml(previewText)}</mj-preview>`);
    }

    const sectionsMjml = design.sections.map(renderSectionToMjml).join('\n    ');

    return `<mjml>
  <mj-head>
    ${headParts.join('\n    ')}
  </mj-head>
  <mj-body background-color="${escapeXml(styles.backgroundColor)}" width="${escapeXml(styles.contentWidth)}">
    ${sectionsMjml}
  </mj-body>
</mjml>`;
  }

  /**
   * Compiles raw MJML markup into responsive HTML with strict error reporting.
   */
  compileMjml(mjmlMarkup) {
    if (typeof mjmlMarkup !== 'string' || mjmlMarkup.trim().length === 0) {
      throw new BadRequestException('MJML markup cannot be empty.');
    }

    let output;
    try {
      output = mjml2html(mjmlMarkup, {
        validationLevel: 'strict',
        minify: false,
      });
    } catch (error) {
      throw new UnprocessableEntityException({
        message: 'Failed to compile email template markup.',
        errors: [
          {
            field: 'designJson',
            message: 'Template structure could not be compiled into valid email HTML.',
          },
        ],
      });
    }

    if (Array.isArray(output.errors) && output.errors.length > 0) {
      throw new UnprocessableEntityException({
        message: 'Email template compilation produced errors.',
        errors: output.errors.slice(0, 10).map((err) => ({
          field: 'designJson',
          message: err.message || 'Invalid template markup.',
        })),
      });
    }

    return {
      html: output.html,
      warnings: [],
    };
  }

  /**
   * Validates design JSON, sanitizes custom HTML blocks, compiles to responsive
   * email HTML via MJML, and produces a plain-text fallback.
   */
  compileDesign(designJson, metadata = {}) {
    const parsed = designJsonSchema.safeParse(designJson);
    if (!parsed.success) {
      throw new BadRequestException({
        message: 'Invalid template design JSON.',
        errors: parsed.error.issues.map((issue) => ({
          field: issue.path.join('.') || 'designJson',
          message: issue.message,
        })),
      });
    }

    const design = parsed.data;
    if (design.schemaVersion !== SUPPORTED_SCHEMA_VERSION) {
      throw new BadRequestException(
        `Unsupported template schemaVersion. Supported version: ${SUPPORTED_SCHEMA_VERSION}.`,
      );
    }

    const mjmlMarkup = this.buildMjml(design, metadata);
    const { html, warnings } = this.compileMjml(mjmlMarkup);
    const plainText = extractPlainText(design, metadata.subject);

    return {
      designJson: design,
      schemaVersion: design.schemaVersion,
      compiledHtml: html,
      plainText,
      warnings,
    };
  }
}
