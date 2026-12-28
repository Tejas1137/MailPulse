import { TEMPLATE_LIMITS } from '../constants/blockCatalog';
import { createDefaultGlobalStyles, createNodeId } from './designHelpers';
import { isSafeUrl } from './templateValidation';

export const PLAIN_TEXT_BLOCK_ID = 'plain-text-body';
export const CODE_EDITOR_BLOCK_ID = 'code-editor-source';

export function detectTemplateMode(template, explicitMode) {
  if (explicitMode === 'plain-text' || explicitMode === 'code' || explicitMode === 'drag-drop') {
    return explicitMode;
  }

  const sections = template?.designJson?.sections;
  if (Array.isArray(sections) && sections.length === 1) {
    const blocks = sections[0]?.columns?.[0]?.blocks;
    if (Array.isArray(blocks) && blocks.length === 1) {
      if (blocks[0].id === PLAIN_TEXT_BLOCK_ID && blocks[0].type === 'text') {
        return 'plain-text';
      }
      if (blocks[0].id === CODE_EDITOR_BLOCK_ID && blocks[0].type === 'html') {
        return 'code';
      }
    }
  }

  return 'drag-drop';
}

export function buildPlainTextDesign(content = '') {
  return {
    schemaVersion: TEMPLATE_LIMITS.SCHEMA_VERSION,
    globalStyles: {
      ...createDefaultGlobalStyles(),
      backgroundColor: '#FFFFFF',
      contentWidth: '600px',
    },
    sections: [
      {
        id: 'sec-plain-text',
        role: 'body',
        backgroundColor: '#FFFFFF',
        padding: '24px 0px',
        columns: [
          {
            id: 'col-plain-text',
            width: '100%',
            blocks: [
              {
                id: PLAIN_TEXT_BLOCK_ID,
                type: 'text',
                content: String(content || ''),
                color: '#1E293B',
                fontSize: '15px',
                lineHeight: '1.6',
                align: 'left',
                padding: '8px 24px',
              },
            ],
          },
        ],
      },
    ],
  };
}

export function extractPlainTextContent(template) {
  const block = template?.designJson?.sections?.[0]?.columns?.[0]?.blocks?.[0];
  if (block?.id === PLAIN_TEXT_BLOCK_ID && block?.type === 'text') {
    return block.content || '';
  }
  return template?.plainText || '';
}

export function buildCodeEditorDesign(htmlSource = '') {
  return {
    schemaVersion: TEMPLATE_LIMITS.SCHEMA_VERSION,
    globalStyles: {
      ...createDefaultGlobalStyles(),
      backgroundColor: '#FFFFFF',
      contentWidth: '600px',
    },
    sections: [
      {
        id: 'sec-code-editor',
        role: 'body',
        backgroundColor: '#FFFFFF',
        padding: '0px',
        columns: [
          {
            id: 'col-code-editor',
            width: '100%',
            blocks: [
              {
                id: CODE_EDITOR_BLOCK_ID,
                type: 'html',
                content: String(htmlSource || '').slice(0, TEMPLATE_LIMITS.MAX_CUSTOM_HTML_CHARS),
              },
            ],
          },
        ],
      },
    ],
  };
}

export function extractCodeEditorHtml(template) {
  const block = template?.designJson?.sections?.[0]?.columns?.[0]?.blocks?.[0];
  if (block?.id === CODE_EDITOR_BLOCK_ID && block?.type === 'html') {
    return block.content || '';
  }
  return template?.compiledHtml || '';
}

export function buildSmartDesignAlternatives({
  businessName = 'Your Brand',
  primaryColor = '#4F46E5',
  secondaryColor = '#0F172A',
  logoUrl = '',
  heroImageUrl = '',
  headline = 'Your Headline Here',
  body = 'Write your main email message here.',
  ctaText = 'Learn More',
  ctaUrl = 'https://example.com',
}) {
  const safeLogo = isSafeUrl(logoUrl, { allowMailto: false }) ? logoUrl.trim() : '';
  const safeHero = isSafeUrl(heroImageUrl, { allowMailto: false }) ? heroImageUrl.trim() : '';
  const safeCtaUrl = isSafeUrl(ctaUrl, { allowMailto: true }) ? ctaUrl.trim() : 'https://example.com';

  const makeHeaderBlocks = (textColor) => {
    const blocks = [];
    if (safeLogo) {
      blocks.push({
        id: createNodeId('blk'),
        type: 'image',
        src: safeLogo,
        alt: `${businessName} logo`,
        align: 'center',
        width: '140px',
        borderRadius: '4px',
        padding: '4px 24px',
      });
    } else {
      blocks.push({
        id: createNodeId('blk'),
        type: 'heading',
        text: businessName || 'Your Brand',
        level: 'h2',
        color: textColor,
        fontSize: '20px',
        fontWeight: '800',
        align: 'center',
        padding: '6px 24px',
      });
    }
    return blocks;
  };

  // Design 1: Classic Editorial
  const classic = {
    key: 'classic',
    title: 'Classic Editorial',
    subtitle: 'Clean white header, crisp divider, and balanced reading layout.',
    primaryColor,
    secondaryColor,
    designJson: {
      schemaVersion: TEMPLATE_LIMITS.SCHEMA_VERSION,
      globalStyles: {
        ...createDefaultGlobalStyles(),
        linkColor: primaryColor,
      },
      sections: [
        {
          id: createNodeId('sec'),
          role: 'header',
          backgroundColor: '#FFFFFF',
          padding: '20px 0px',
          columns: [
            {
              id: createNodeId('col'),
              width: '100%',
              blocks: [
                ...makeHeaderBlocks(secondaryColor),
                {
                  id: createNodeId('blk'),
                  type: 'divider',
                  color: '#E2E8F0',
                  borderWidth: '1px',
                  borderStyle: 'solid',
                  width: '100%',
                  padding: '10px 24px 0px',
                },
              ],
            },
          ],
        },
        {
          id: createNodeId('sec'),
          role: 'body',
          backgroundColor: '#FFFFFF',
          padding: '24px 0px',
          columns: [
            {
              id: createNodeId('col'),
              width: '100%',
              blocks: [
                ...(safeHero
                  ? [
                      {
                        id: createNodeId('blk'),
                        type: 'image',
                        src: safeHero,
                        alt: headline,
                        align: 'center',
                        borderRadius: '8px',
                        padding: '0px 24px 16px',
                      },
                    ]
                  : []),
                {
                  id: createNodeId('blk'),
                  type: 'heading',
                  text: headline,
                  level: 'h1',
                  color: secondaryColor,
                  fontSize: '26px',
                  fontWeight: '700',
                  align: 'left',
                  padding: '8px 24px',
                },
                {
                  id: createNodeId('blk'),
                  type: 'text',
                  content: body,
                  color: '#334155',
                  fontSize: '15px',
                  lineHeight: '1.6',
                  align: 'left',
                  padding: '6px 24px 14px',
                },
                {
                  id: createNodeId('blk'),
                  type: 'button',
                  label: ctaText || 'Learn More',
                  href: safeCtaUrl,
                  backgroundColor: primaryColor,
                  color: '#FFFFFF',
                  borderRadius: '8px',
                  fontSize: '14px',
                  align: 'left',
                  innerPadding: '12px 24px',
                  padding: '10px 24px',
                },
              ],
            },
          ],
        },
      ],
    },
  };

  // Design 2: Bold Hero
  const boldHero = {
    key: 'bold-hero',
    title: 'Bold Hero',
    subtitle: 'Full-width branded hero banner with centered call to action.',
    primaryColor,
    secondaryColor,
    designJson: {
      schemaVersion: TEMPLATE_LIMITS.SCHEMA_VERSION,
      globalStyles: {
        ...createDefaultGlobalStyles(),
        linkColor: primaryColor,
      },
      sections: [
        {
          id: createNodeId('sec'),
          role: 'header',
          backgroundColor: secondaryColor,
          padding: '32px 0px',
          columns: [
            {
              id: createNodeId('col'),
              width: '100%',
              blocks: [
                ...makeHeaderBlocks('#FFFFFF'),
                {
                  id: createNodeId('blk'),
                  type: 'heading',
                  text: headline,
                  level: 'h1',
                  color: '#FFFFFF',
                  fontSize: '28px',
                  fontWeight: '800',
                  align: 'center',
                  padding: '10px 24px',
                },
                {
                  id: createNodeId('blk'),
                  type: 'button',
                  label: ctaText || 'Learn More',
                  href: safeCtaUrl,
                  backgroundColor: primaryColor,
                  color: '#FFFFFF',
                  borderRadius: '8px',
                  fontSize: '14px',
                  align: 'center',
                  innerPadding: '12px 28px',
                  padding: '12px 24px',
                },
              ],
            },
          ],
        },
        {
          id: createNodeId('sec'),
          role: 'body',
          backgroundColor: '#FFFFFF',
          padding: '24px 0px',
          columns: [
            {
              id: createNodeId('col'),
              width: '100%',
              blocks: [
                ...(safeHero
                  ? [
                      {
                        id: createNodeId('blk'),
                        type: 'image',
                        src: safeHero,
                        alt: headline,
                        align: 'center',
                        borderRadius: '8px',
                        padding: '0px 24px 12px',
                      },
                    ]
                  : []),
                {
                  id: createNodeId('blk'),
                  type: 'text',
                  content: body,
                  color: '#334155',
                  fontSize: '15px',
                  lineHeight: '1.6',
                  align: 'center',
                  padding: '8px 28px',
                },
              ],
            },
          ],
        },
      ],
    },
  };

  // Design 3: Modern Accent Card
  const modernAccent = {
    key: 'modern-accent',
    title: 'Modern Accent',
    subtitle: 'Vibrant brand-color header paired with clean soft footer.',
    primaryColor,
    secondaryColor,
    designJson: {
      schemaVersion: TEMPLATE_LIMITS.SCHEMA_VERSION,
      globalStyles: {
        ...createDefaultGlobalStyles(),
        linkColor: primaryColor,
      },
      sections: [
        {
          id: createNodeId('sec'),
          role: 'header',
          backgroundColor: primaryColor,
          padding: '24px 0px',
          columns: [
            {
              id: createNodeId('col'),
              width: '100%',
              blocks: makeHeaderBlocks('#FFFFFF'),
            },
          ],
        },
        {
          id: createNodeId('sec'),
          role: 'body',
          backgroundColor: '#FFFFFF',
          padding: '28px 0px',
          columns: [
            {
              id: createNodeId('col'),
              width: '100%',
              blocks: [
                ...(safeHero
                  ? [
                      {
                        id: createNodeId('blk'),
                        type: 'image',
                        src: safeHero,
                        alt: headline,
                        align: 'center',
                        borderRadius: '10px',
                        padding: '0px 24px 14px',
                      },
                    ]
                  : []),
                {
                  id: createNodeId('blk'),
                  type: 'heading',
                  text: headline,
                  level: 'h1',
                  color: secondaryColor,
                  fontSize: '25px',
                  fontWeight: '700',
                  align: 'center',
                  padding: '6px 24px',
                },
                {
                  id: createNodeId('blk'),
                  type: 'text',
                  content: body,
                  color: '#475569',
                  fontSize: '14px',
                  lineHeight: '1.6',
                  align: 'center',
                  padding: '6px 28px 14px',
                },
                {
                  id: createNodeId('blk'),
                  type: 'button',
                  label: ctaText || 'Learn More',
                  href: safeCtaUrl,
                  backgroundColor: secondaryColor,
                  color: '#FFFFFF',
                  borderRadius: '6px',
                  fontSize: '14px',
                  align: 'center',
                  innerPadding: '11px 24px',
                  padding: '8px 24px',
                },
              ],
            },
          ],
        },
        {
          id: createNodeId('sec'),
          role: 'footer',
          backgroundColor: '#F8FAFC',
          padding: '16px 0px',
          columns: [
            {
              id: createNodeId('col'),
              width: '100%',
              blocks: [
                {
                  id: createNodeId('blk'),
                  type: 'text',
                  content: `${businessName} — Sent with MailPulse`,
                  color: '#64748B',
                  fontSize: '12px',
                  lineHeight: '1.5',
                  align: 'center',
                  padding: '6px 24px',
                },
              ],
            },
          ],
        },
      ],
    },
  };

  return [classic, boldHero, modernAccent];
}

export function buildRssDigestDesign({
  feed,
  includeTitle = true,
  includeExcerpt = true,
  includeImage = true,
  includeLink = true,
  includeDate = true,
  frequency = 'weekly',
  maxArticles = 5,
}) {
  const articles = (feed?.items || []).slice(0, maxArticles);
  const sections = [
    {
      id: createNodeId('sec'),
      role: 'header',
      backgroundColor: '#0F172A',
      padding: '28px 0px',
      columns: [
        {
          id: createNodeId('col'),
          width: '100%',
          blocks: [
            {
              id: createNodeId('blk'),
              type: 'text',
              content: `RSS DIGEST · ${String(frequency || 'weekly').toUpperCase()}`,
              color: '#A5B4FC',
              fontSize: '12px',
              lineHeight: '1.4',
              align: 'center',
              padding: '4px 24px',
            },
            {
              id: createNodeId('blk'),
              type: 'heading',
              text: feed?.feedTitle || 'Latest Feed Updates',
              level: 'h1',
              color: '#FFFFFF',
              fontSize: '26px',
              fontWeight: '700',
              align: 'center',
              padding: '6px 24px',
            },
            ...(feed?.feedDescription
              ? [
                  {
                    id: createNodeId('blk'),
                    type: 'text',
                    content: feed.feedDescription,
                    color: '#CBD5E1',
                    fontSize: '14px',
                    lineHeight: '1.5',
                    align: 'center',
                    padding: '4px 28px',
                  },
                ]
              : []),
          ],
        },
      ],
    },
  ];

  if (articles.length === 0) {
    sections.push({
      id: createNodeId('sec'),
      role: 'body',
      backgroundColor: '#FFFFFF',
      padding: '24px 0px',
      columns: [
        {
          id: createNodeId('col'),
          width: '100%',
          blocks: [
            {
              id: createNodeId('blk'),
              type: 'text',
              content: 'No articles were loaded from this RSS feed yet.',
              color: '#64748B',
              fontSize: '14px',
              lineHeight: '1.6',
              align: 'center',
              padding: '12px 24px',
            },
          ],
        },
      ],
    });
  } else {
    for (const article of articles) {
      const blocks = [];
      if (includeImage && article.imageUrl && isSafeUrl(article.imageUrl, { allowMailto: false })) {
        blocks.push({
          id: createNodeId('blk'),
          type: 'image',
          src: article.imageUrl,
          alt: article.title || 'Article image',
          href: article.link && isSafeUrl(article.link, { allowMailto: false }) ? article.link : undefined,
          align: 'center',
          borderRadius: '8px',
          padding: '4px 24px 10px',
        });
      }
      if (includeDate && article.publishedAt) {
        blocks.push({
          id: createNodeId('blk'),
          type: 'text',
          content: new Date(article.publishedAt).toDateString(),
          color: '#64748B',
          fontSize: '12px',
          lineHeight: '1.4',
          align: 'left',
          padding: '2px 24px',
        });
      }
      if (includeTitle) {
        blocks.push({
          id: createNodeId('blk'),
          type: 'heading',
          text: article.title || 'Untitled article',
          level: 'h2',
          color: '#0F172A',
          fontSize: '19px',
          fontWeight: '700',
          align: 'left',
          padding: '4px 24px',
        });
      }
      if (includeExcerpt && article.excerpt) {
        blocks.push({
          id: createNodeId('blk'),
          type: 'text',
          content: article.excerpt,
          color: '#475569',
          fontSize: '14px',
          lineHeight: '1.6',
          align: 'left',
          padding: '4px 24px 10px',
        });
      }
      if (includeLink && article.link && isSafeUrl(article.link, { allowMailto: false })) {
        blocks.push({
          id: createNodeId('blk'),
          type: 'button',
          label: 'Read Article',
          href: article.link,
          backgroundColor: '#4F46E5',
          color: '#FFFFFF',
          borderRadius: '6px',
          fontSize: '13px',
          align: 'left',
          innerPadding: '9px 18px',
          padding: '6px 24px 10px',
        });
      }
      blocks.push({
        id: createNodeId('blk'),
        type: 'divider',
        color: '#E2E8F0',
        borderWidth: '1px',
        borderStyle: 'solid',
        width: '100%',
        padding: '12px 24px 0px',
      });

      if (blocks.length > 0) {
        sections.push({
          id: createNodeId('sec'),
          role: 'body',
          backgroundColor: '#FFFFFF',
          padding: '14px 0px',
          columns: [
            {
              id: createNodeId('col'),
              width: '100%',
              blocks,
            },
          ],
        });
      }
    }
  }

  return {
    schemaVersion: TEMPLATE_LIMITS.SCHEMA_VERSION,
    globalStyles: createDefaultGlobalStyles(),
    sections,
  };
}
