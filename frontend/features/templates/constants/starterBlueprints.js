export const TEMPLATE_SCHEMA_VERSION = 1;

export const TEMPLATE_STATUS_OPTIONS = [
  { label: 'All Statuses', value: 'ALL' },
  { label: 'Draft', value: 'DRAFT' },
  { label: 'Published', value: 'PUBLISHED' },
  { label: 'Archived', value: 'ARCHIVED' },
];

export const TEMPLATE_STATUS_META = {
  DRAFT: { label: 'Draft', color: 'default' },
  PUBLISHED: { label: 'Published', color: 'success' },
  ARCHIVED: { label: 'Archived', color: 'warning' },
};

export const BLUEPRINT_CATEGORIES = Object.freeze([
  { key: 'all', label: 'All Templates' },
  { key: 'newsletters', label: 'Newsletters' },
  { key: 'promotions', label: 'Promotions' },
  { key: 'product-launch', label: 'Product Launch' },
  { key: 'announcements', label: 'Announcements' },
  { key: 'welcome-emails', label: 'Welcome Emails' },
  { key: 'events', label: 'Events' },
]);

const BASE_GLOBAL_STYLES = {
  backgroundColor: '#F5F7FB',
  contentWidth: '600px',
  fontFamily: 'Arial, Helvetica, sans-serif',
  textColor: '#334155',
  linkColor: '#4F46E5',
};

function createBlankDesign() {
  return {
    schemaVersion: TEMPLATE_SCHEMA_VERSION,
    globalStyles: { ...BASE_GLOBAL_STYLES },
    sections: [
      {
        id: 'sec-main-1',
        role: 'body',
        backgroundColor: '#FFFFFF',
        padding: '24px 0px',
        columns: [
          {
            id: 'col-main-1',
            width: '100%',
            blocks: [],
          },
        ],
      },
    ],
  };
}

function createSimpleAnnouncementDesign() {
  return {
    schemaVersion: TEMPLATE_SCHEMA_VERSION,
    globalStyles: { ...BASE_GLOBAL_STYLES },
    sections: [
      {
        id: 'sec-header-1',
        role: 'header',
        backgroundColor: '#0F172A',
        padding: '20px 0px',
        columns: [
          {
            id: 'col-header-1',
            width: '100%',
            blocks: [
              {
                id: 'blk-brand-heading',
                type: 'heading',
                text: 'MailPulse Updates',
                level: 'h2',
                color: '#FFFFFF',
                fontSize: '20px',
                fontWeight: '700',
                align: 'center',
                padding: '8px 24px',
              },
            ],
          },
        ],
      },
      {
        id: 'sec-body-1',
        role: 'body',
        backgroundColor: '#FFFFFF',
        padding: '32px 0px',
        columns: [
          {
            id: 'col-body-1',
            width: '100%',
            blocks: [
              {
                id: 'blk-main-heading',
                type: 'heading',
                text: 'Share your latest news',
                level: 'h1',
                color: '#0F172A',
                fontSize: '28px',
                fontWeight: '700',
                align: 'left',
                padding: '12px 24px',
              },
              {
                id: 'blk-intro-text',
                type: 'text',
                content:
                  'Highlight your product update, upcoming event, or important announcement with a clear message and a focused call to action.',
                color: '#334155',
                fontSize: '15px',
                lineHeight: '1.6',
                align: 'left',
                padding: '8px 24px',
              },
              {
                id: 'blk-primary-cta',
                type: 'button',
                label: 'Learn More',
                href: 'https://example.com',
                backgroundColor: '#4F46E5',
                color: '#FFFFFF',
                borderRadius: '8px',
                fontSize: '14px',
                align: 'left',
                innerPadding: '12px 24px',
                padding: '20px 24px',
              },
            ],
          },
        ],
      },
      {
        id: 'sec-footer-1',
        role: 'footer',
        backgroundColor: '#F8FAFC',
        padding: '20px 0px',
        columns: [
          {
            id: 'col-footer-1',
            width: '100%',
            blocks: [
              {
                id: 'blk-footer-divider',
                type: 'divider',
                color: '#E2E8F0',
                borderWidth: '1px',
                borderStyle: 'solid',
                width: '100%',
                padding: '0px 24px 12px',
              },
              {
                id: 'blk-footer-text',
                type: 'text',
                content: 'You are receiving this email because you subscribed to updates from our team.',
                color: '#64748B',
                fontSize: '12px',
                lineHeight: '1.5',
                align: 'center',
                padding: '8px 24px',
              },
            ],
          },
        ],
      },
    ],
  };
}

function createTwoColumnNewsletterDesign() {
  return {
    schemaVersion: TEMPLATE_SCHEMA_VERSION,
    globalStyles: { ...BASE_GLOBAL_STYLES },
    sections: [
      {
        id: 'sec-news-header',
        role: 'header',
        backgroundColor: '#4F46E5',
        padding: '24px 0px',
        columns: [
          {
            id: 'col-news-header',
            width: '100%',
            blocks: [
              {
                id: 'blk-news-title',
                type: 'heading',
                text: 'Monthly Newsletter',
                level: 'h1',
                color: '#FFFFFF',
                fontSize: '26px',
                fontWeight: '700',
                align: 'center',
                padding: '8px 24px',
              },
              {
                id: 'blk-news-subtitle',
                type: 'text',
                content: 'Top stories, product highlights, and resources curated for your audience.',
                color: '#E0E7FF',
                fontSize: '14px',
                lineHeight: '1.5',
                align: 'center',
                padding: '4px 24px 8px',
              },
            ],
          },
        ],
      },
      {
        id: 'sec-news-twocol',
        role: 'body',
        backgroundColor: '#FFFFFF',
        padding: '28px 0px',
        columns: [
          {
            id: 'col-news-left',
            width: '50%',
            padding: '0px 12px',
            verticalAlign: 'top',
            blocks: [
              {
                id: 'blk-col1-heading',
                type: 'heading',
                text: 'Feature Spotlight',
                level: 'h2',
                color: '#0F172A',
                fontSize: '18px',
                fontWeight: '700',
                align: 'left',
                padding: '8px 12px',
              },
              {
                id: 'blk-col1-text',
                type: 'text',
                content: 'Summarize your top story or highlight a key milestone readers should know about.',
                color: '#334155',
                fontSize: '14px',
                lineHeight: '1.6',
                align: 'left',
                padding: '6px 12px',
              },
              {
                id: 'blk-col1-button',
                type: 'button',
                label: 'Read Story',
                href: 'https://example.com/story-one',
                backgroundColor: '#4F46E5',
                color: '#FFFFFF',
                borderRadius: '6px',
                fontSize: '13px',
                align: 'left',
                innerPadding: '10px 18px',
                padding: '12px 12px',
              },
            ],
          },
          {
            id: 'col-news-right',
            width: '50%',
            padding: '0px 12px',
            verticalAlign: 'top',
            blocks: [
              {
                id: 'blk-col2-heading',
                type: 'heading',
                text: 'Community Guide',
                level: 'h2',
                color: '#0F172A',
                fontSize: '18px',
                fontWeight: '700',
                align: 'left',
                padding: '8px 12px',
              },
              {
                id: 'blk-col2-text',
                type: 'text',
                content: 'Share helpful tips, upcoming events, or a quick link to your newest resource.',
                color: '#334155',
                fontSize: '14px',
                lineHeight: '1.6',
                align: 'left',
                padding: '6px 12px',
              },
              {
                id: 'blk-col2-button',
                type: 'button',
                label: 'View Guide',
                href: 'https://example.com/guide',
                backgroundColor: '#0F172A',
                color: '#FFFFFF',
                borderRadius: '6px',
                fontSize: '13px',
                align: 'left',
                innerPadding: '10px 18px',
                padding: '12px 12px',
              },
            ],
          },
        ],
      },
      {
        id: 'sec-news-footer',
        role: 'footer',
        backgroundColor: '#F8FAFC',
        padding: '20px 0px',
        columns: [
          {
            id: 'col-news-footer',
            width: '100%',
            blocks: [
              {
                id: 'blk-news-social',
                type: 'social',
                align: 'center',
                iconSize: '24px',
                padding: '8px 24px',
                links: [
                  { network: 'linkedin', url: 'https://linkedin.com', label: 'LinkedIn' },
                  { network: 'web', url: 'https://example.com', label: 'Website' },
                ],
              },
              {
                id: 'blk-news-footer-text',
                type: 'text',
                content: 'Thanks for reading. Update your email preferences anytime.',
                color: '#64748B',
                fontSize: '12px',
                lineHeight: '1.5',
                align: 'center',
                padding: '8px 24px',
              },
            ],
          },
        ],
      },
    ],
  };
}

function createPromotionDesign() {
  return {
    schemaVersion: TEMPLATE_SCHEMA_VERSION,
    globalStyles: { ...BASE_GLOBAL_STYLES },
    sections: [
      {
        id: 'sec-promo-hero',
        role: 'header',
        backgroundColor: '#1E293B',
        padding: '32px 0px',
        columns: [
          {
            id: 'col-promo-hero',
            width: '100%',
            blocks: [
              {
                id: 'blk-promo-kicker',
                type: 'text',
                content: 'LIMITED-TIME OFFER',
                color: '#A5B4FC',
                fontSize: '12px',
                lineHeight: '1.4',
                align: 'center',
                padding: '4px 24px',
              },
              {
                id: 'blk-promo-heading',
                type: 'heading',
                text: 'Save 25% on your annual plan',
                level: 'h1',
                color: '#FFFFFF',
                fontSize: '28px',
                fontWeight: '800',
                align: 'center',
                padding: '8px 24px',
              },
              {
                id: 'blk-promo-copy',
                type: 'text',
                content: 'Give your audience a compelling reason to act today with a clear offer and single focused action.',
                color: '#E2E8F0',
                fontSize: '14px',
                lineHeight: '1.6',
                align: 'center',
                padding: '6px 24px 12px',
              },
              {
                id: 'blk-promo-cta',
                type: 'button',
                label: 'Claim Offer',
                href: 'https://example.com/offer',
                backgroundColor: '#4F46E5',
                color: '#FFFFFF',
                borderRadius: '8px',
                fontSize: '15px',
                align: 'center',
                innerPadding: '12px 28px',
                padding: '12px 24px',
              },
            ],
          },
        ],
      },
      {
        id: 'sec-promo-details',
        role: 'body',
        backgroundColor: '#FFFFFF',
        padding: '24px 0px',
        columns: [
          {
            id: 'col-promo-details',
            width: '100%',
            blocks: [
              {
                id: 'blk-promo-note',
                type: 'text',
                content: 'Use code SAVE25 at checkout before the offer ends. Reach out if your team has any questions.',
                color: '#475569',
                fontSize: '13px',
                lineHeight: '1.6',
                align: 'center',
                padding: '8px 24px',
              },
            ],
          },
        ],
      },
    ],
  };
}

function createProductLaunchDesign() {
  return {
    schemaVersion: TEMPLATE_SCHEMA_VERSION,
    globalStyles: { ...BASE_GLOBAL_STYLES },
    sections: [
      {
        id: 'sec-launch-top',
        role: 'header',
        backgroundColor: '#FFFFFF',
        padding: '24px 0px',
        columns: [
          {
            id: 'col-launch-top',
            width: '100%',
            blocks: [
              {
                id: 'blk-launch-kicker',
                type: 'text',
                content: 'NOW AVAILABLE',
                color: '#4F46E5',
                fontSize: '12px',
                lineHeight: '1.4',
                align: 'left',
                padding: '4px 24px',
              },
              {
                id: 'blk-launch-heading',
                type: 'heading',
                text: 'Introducing our newest release',
                level: 'h1',
                color: '#0F172A',
                fontSize: '28px',
                fontWeight: '700',
                align: 'left',
                padding: '6px 24px',
              },
              {
                id: 'blk-launch-copy',
                type: 'text',
                content: 'Walk subscribers through what is new, why it matters, and how to try it in minutes.',
                color: '#334155',
                fontSize: '15px',
                lineHeight: '1.6',
                align: 'left',
                padding: '6px 24px',
              },
              {
                id: 'blk-launch-cta',
                type: 'button',
                label: 'Explore What Is New',
                href: 'https://example.com/launch',
                backgroundColor: '#0F172A',
                color: '#FFFFFF',
                borderRadius: '8px',
                fontSize: '14px',
                align: 'left',
                innerPadding: '12px 24px',
                padding: '16px 24px',
              },
            ],
          },
        ],
      },
      {
        id: 'sec-launch-features',
        role: 'body',
        backgroundColor: '#F8FAFC',
        padding: '20px 0px',
        columns: [
          {
            id: 'col-launch-f1',
            width: '50%',
            padding: '0px 12px',
            verticalAlign: 'top',
            blocks: [
              {
                id: 'blk-f1-title',
                type: 'heading',
                text: 'Faster Workflow',
                level: 'h3',
                color: '#0F172A',
                fontSize: '16px',
                fontWeight: '700',
                align: 'left',
                padding: '6px 12px',
              },
              {
                id: 'blk-f1-text',
                type: 'text',
                content: 'Streamline routine steps so your team can focus on creative work.',
                color: '#475569',
                fontSize: '13px',
                lineHeight: '1.5',
                align: 'left',
                padding: '4px 12px',
              },
            ],
          },
          {
            id: 'col-launch-f2',
            width: '50%',
            padding: '0px 12px',
            verticalAlign: 'top',
            blocks: [
              {
                id: 'blk-f2-title',
                type: 'heading',
                text: 'Built to Scale',
                level: 'h3',
                color: '#0F172A',
                fontSize: '16px',
                fontWeight: '700',
                align: 'left',
                padding: '6px 12px',
              },
              {
                id: 'blk-f2-text',
                type: 'text',
                content: 'Designed for growing teams with clean, reliable controls.',
                color: '#475569',
                fontSize: '13px',
                lineHeight: '1.5',
                align: 'left',
                padding: '4px 12px',
              },
            ],
          },
        ],
      },
    ],
  };
}

function createWelcomeEmailDesign() {
  return {
    schemaVersion: TEMPLATE_SCHEMA_VERSION,
    globalStyles: { ...BASE_GLOBAL_STYLES },
    sections: [
      {
        id: 'sec-welcome-body',
        role: 'body',
        backgroundColor: '#FFFFFF',
        padding: '32px 0px',
        columns: [
          {
            id: 'col-welcome-body',
            width: '100%',
            blocks: [
              {
                id: 'blk-welcome-heading',
                type: 'heading',
                text: 'Welcome to our community',
                level: 'h1',
                color: '#0F172A',
                fontSize: '26px',
                fontWeight: '700',
                align: 'center',
                padding: '10px 24px',
              },
              {
                id: 'blk-welcome-copy',
                type: 'text',
                content:
                  'We are glad you are here. Take a quick look around to get the most out of your new account, and reply anytime if you need a hand.',
                color: '#334155',
                fontSize: '15px',
                lineHeight: '1.6',
                align: 'center',
                padding: '8px 24px',
              },
              {
                id: 'blk-welcome-cta',
                type: 'button',
                label: 'Get Started',
                href: 'https://example.com/welcome',
                backgroundColor: '#16A34A',
                color: '#FFFFFF',
                borderRadius: '8px',
                fontSize: '14px',
                align: 'center',
                innerPadding: '12px 28px',
                padding: '18px 24px',
              },
              {
                id: 'blk-welcome-div',
                type: 'divider',
                color: '#E2E8F0',
                borderWidth: '1px',
                borderStyle: 'solid',
                width: '100%',
                padding: '16px 24px 8px',
              },
              {
                id: 'blk-welcome-signoff',
                type: 'text',
                content: 'Warm regards,\nThe Team',
                color: '#64748B',
                fontSize: '13px',
                lineHeight: '1.6',
                align: 'center',
                padding: '8px 24px',
              },
            ],
          },
        ],
      },
    ],
  };
}

function createEventInvitationDesign() {
  return {
    schemaVersion: TEMPLATE_SCHEMA_VERSION,
    globalStyles: { ...BASE_GLOBAL_STYLES },
    sections: [
      {
        id: 'sec-event-head',
        role: 'header',
        backgroundColor: '#0F172A',
        padding: '28px 0px',
        columns: [
          {
            id: 'col-event-head',
            width: '100%',
            blocks: [
              {
                id: 'blk-event-kicker',
                type: 'text',
                content: 'LIVE WEBINAR INVITATION',
                color: '#93C5FD',
                fontSize: '12px',
                lineHeight: '1.4',
                align: 'center',
                padding: '4px 24px',
              },
              {
                id: 'blk-event-title',
                type: 'heading',
                text: 'Join our upcoming live session',
                level: 'h1',
                color: '#FFFFFF',
                fontSize: '26px',
                fontWeight: '700',
                align: 'center',
                padding: '8px 24px',
              },
            ],
          },
        ],
      },
      {
        id: 'sec-event-body',
        role: 'body',
        backgroundColor: '#FFFFFF',
        padding: '24px 0px',
        columns: [
          {
            id: 'col-event-body',
            width: '100%',
            blocks: [
              {
                id: 'blk-event-details',
                type: 'text',
                content: 'Date: Add your event date\nTime: Add start time and timezone\nFormat: Live session + Q&A',
                color: '#0F172A',
                fontSize: '14px',
                lineHeight: '1.8',
                align: 'center',
                padding: '8px 24px',
              },
              {
                id: 'blk-event-copy',
                type: 'text',
                content: 'Save your seat to hear practical insights from our speakers and join the live Q&A.',
                color: '#475569',
                fontSize: '14px',
                lineHeight: '1.6',
                align: 'center',
                padding: '6px 24px 12px',
              },
              {
                id: 'blk-event-cta',
                type: 'button',
                label: 'Reserve My Seat',
                href: 'https://example.com/register',
                backgroundColor: '#4F46E5',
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
    ],
  };
}

export const STARTER_BLUEPRINTS = [
  {
    key: 'blank',
    title: 'Blank Canvas',
    category: 'all',
    categoryLabel: 'Blank',
    description: 'Start fresh with a clean single-column canvas ready for your blocks.',
    badge: 'Flexible',
    buildDesign: createBlankDesign,
  },
  {
    key: 'announcement',
    title: 'Simple Announcement',
    category: 'announcements',
    categoryLabel: 'Announcements',
    description: 'Crisp header, clear headline, focused copy, primary button, and footer.',
    badge: 'Popular',
    buildDesign: createSimpleAnnouncementDesign,
  },
  {
    key: 'two-column-newsletter',
    title: 'Two-Column Newsletter',
    category: 'newsletters',
    categoryLabel: 'Newsletters',
    description: 'Branded header, side-by-side feature columns, CTAs, and social footer.',
    badge: 'Newsletter',
    buildDesign: createTwoColumnNewsletterDesign,
  },
  {
    key: 'promotion',
    title: 'Seasonal Promotion',
    category: 'promotions',
    categoryLabel: 'Promotions',
    description: 'Bold dark hero block built to highlight an offer and single clear action.',
    badge: 'Promotion',
    buildDesign: createPromotionDesign,
  },
  {
    key: 'product-launch',
    title: 'Product Launch Spotlight',
    category: 'product-launch',
    categoryLabel: 'Product Launch',
    description: 'Clean launch announcement paired with a two-column feature highlight row.',
    badge: 'Launch',
    buildDesign: createProductLaunchDesign,
  },
  {
    key: 'welcome',
    title: 'Warm Welcome Email',
    category: 'welcome-emails',
    categoryLabel: 'Welcome Emails',
    description: 'Friendly onboarding message with centered CTA and simple sign-off.',
    badge: 'Onboarding',
    buildDesign: createWelcomeEmailDesign,
  },
  {
    key: 'event',
    title: 'Event Invitation',
    category: 'events',
    categoryLabel: 'Events',
    description: 'Webinar or live event invite featuring schedule details and RSVP button.',
    badge: 'Event',
    buildDesign: createEventInvitationDesign,
  },
];

export function getBlueprintDesign(blueprintKey) {
  const blueprint =
    STARTER_BLUEPRINTS.find((item) => item.key === blueprintKey) || STARTER_BLUEPRINTS[0];
  return blueprint.buildDesign();
}
