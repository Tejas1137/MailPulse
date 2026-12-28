'use client';

import { Divider, Flex, Tag, Typography } from 'antd';
import {
  CodeOutlined,
  FacebookOutlined,
  GithubOutlined,
  GlobalOutlined,
  InstagramOutlined,
  LinkedinOutlined,
  PictureOutlined,
  TwitterOutlined,
  YoutubeOutlined,
} from '@ant-design/icons';
import { SOCIAL_NETWORK_OPTIONS } from '../constants/blockCatalog';
import { isSafeUrl } from '../utils/templateValidation';

const NETWORK_LABEL_MAP = SOCIAL_NETWORK_OPTIONS.reduce((acc, item) => {
  acc[item.value] = item.label;
  return acc;
}, {});

const NETWORK_ICON_MAP = {
  facebook: <FacebookOutlined />,
  x: <TwitterOutlined />,
  twitter: <TwitterOutlined />,
  linkedin: <LinkedinOutlined />,
  instagram: <InstagramOutlined />,
  youtube: <YoutubeOutlined />,
  github: <GithubOutlined />,
  web: <GlobalOutlined />,
};

const NETWORK_COLOR_MAP = {
  facebook: '#1877F2',
  x: '#0F172A',
  twitter: '#0EA5E9',
  linkedin: '#0A66C2',
  instagram: '#E4405F',
  youtube: '#FF0000',
  github: '#1E293B',
  web: '#4F46E5',
};

function justifyFromAlign(align) {
  if (align === 'left') return 'flex-start';
  if (align === 'right') return 'flex-end';
  return 'center';
}

export default function BlockPreviewRenderer({ block, globalStyles, isActive = false }) {
  if (!block) return null;

  switch (block.type) {
    case 'heading': {
      const TagName =
        block.level === 'h1' ? 'h1' : block.level === 'h3' ? 'h3' : 'h2';
      return (
        <div
          style={{
            padding: block.padding || '12px 24px',
            textAlign: block.align || 'left',
          }}
        >
          <TagName
            style={{
              margin: 0,
              color: block.color || globalStyles?.textColor || '#0F172A',
              fontSize: block.fontSize || '24px',
              fontWeight: Number(block.fontWeight || 700),
              fontFamily: globalStyles?.fontFamily || 'Arial, Helvetica, sans-serif',
              lineHeight: 1.25,
              wordBreak: 'break-word',
            }}
          >
            {block.text || 'Heading text'}
          </TagName>
        </div>
      );
    }

    case 'text':
      return (
        <div
          style={{
            padding: block.padding || '10px 24px',
            textAlign: block.align || 'left',
          }}
        >
          <p
            style={{
              margin: 0,
              color: block.color || globalStyles?.textColor || '#334155',
              fontSize: block.fontSize || '14px',
              lineHeight: block.lineHeight || '1.6',
              fontFamily: globalStyles?.fontFamily || 'Arial, Helvetica, sans-serif',
              whiteSpace: 'pre-wrap',
              wordBreak: 'break-word',
            }}
          >
            {block.content || 'Write your email copy here.'}
          </p>
        </div>
      );

    case 'image': {
      const validSrc = isSafeUrl(block.src, { allowMailto: false });
      return (
        <Flex
          justify={justifyFromAlign(block.align)}
          style={{ padding: block.padding || '12px 24px' }}
        >
          {validSrc ? (
            <img
              src={block.src}
              alt={block.alt || 'Email image'}
              style={{
                display: 'block',
                maxWidth: '100%',
                width: block.width || 'auto',
                height: 'auto',
                borderRadius: block.borderRadius || '0px',
              }}
            />
          ) : (
            <Flex
              vertical
              align="center"
              justify="center"
              gap={4}
              style={{
                width: '100%',
                padding: '28px 16px',
                borderRadius: 6,
                backgroundColor: '#F8FAFC',
                border: '1px dashed #CBD5E1',
              }}
            >
              <PictureOutlined style={{ fontSize: 22, color: '#94A3B8' }} />
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                Enter a valid http:// or https:// image URL
              </Typography.Text>
            </Flex>
          )}
        </Flex>
      );
    }

    case 'button':
      return (
        <Flex
          justify={justifyFromAlign(block.align)}
          style={{ padding: block.padding || '16px 24px' }}
        >
          <span
            style={{
              display: 'inline-block',
              backgroundColor: block.backgroundColor || '#4F46E5',
              color: block.color || '#FFFFFF',
              borderRadius: block.borderRadius || '8px',
              fontSize: block.fontSize || '14px',
              fontWeight: 600,
              fontFamily: globalStyles?.fontFamily || 'Arial, Helvetica, sans-serif',
              padding: block.innerPadding || '12px 24px',
              lineHeight: 1.2,
              textAlign: 'center',
              wordBreak: 'break-word',
            }}
          >
            {block.label || 'Button'}
          </span>
        </Flex>
      );

    case 'divider':
      return (
        <div style={{ padding: block.padding || '12px 24px' }}>
          <Flex justify="center">
            <div style={{ width: block.width || '100%' }}>
              <Divider
                plain
                style={{
                  margin: 0,
                  borderTopColor: block.color || '#E2E8F0',
                  borderTopWidth: block.borderWidth || '1px',
                  borderTopStyle: block.borderStyle || 'solid',
                }}
              />
            </div>
          </Flex>
        </div>
      );

    case 'spacer':
      return (
        <Flex
          align="center"
          justify="center"
          style={{
            height: block.height || '24px',
            minHeight: 8,
            backgroundColor: isActive ? 'rgba(79, 70, 229, 0.05)' : 'transparent',
          }}
        >
          {isActive ? (
            <Typography.Text style={{ fontSize: 10, color: '#6366F1' }}>
              Spacer · {block.height || '24px'}
            </Typography.Text>
          ) : null}
        </Flex>
      );

    case 'social': {
      const iconPx = Math.max(16, Math.min(48, parseInt(block.iconSize, 10) || 24));
      return (
        <Flex
          justify={justifyFromAlign(block.align)}
          wrap="wrap"
          gap={10}
          style={{ padding: block.padding || '12px 24px' }}
        >
          {(block.links || []).length === 0 ? (
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              Add social links in the Design Inspector
            </Typography.Text>
          ) : (
            (block.links || []).map((link, index) => (
              <Flex
                key={`${link.network}-${index}`}
                align="center"
                justify="center"
                title={link.label || NETWORK_LABEL_MAP[link.network] || link.network}
                style={{
                  width: iconPx + 8,
                  height: iconPx + 8,
                  borderRadius: '50%',
                  backgroundColor: NETWORK_COLOR_MAP[link.network] || '#4F46E5',
                  color: '#FFFFFF',
                  fontSize: Math.round(iconPx * 0.58),
                }}
              >
                {NETWORK_ICON_MAP[link.network] || <GlobalOutlined />}
              </Flex>
            ))
          )}
        </Flex>
      );
    }

    case 'html': {
      const snippet = (block.content || '').trim();
      return (
        <Flex
          vertical
          gap={6}
          style={{
            margin: '8px 16px',
            padding: '10px 12px',
            borderRadius: 6,
            backgroundColor: '#F8FAFC',
            border: '1px solid #E2E8F0',
          }}
        >
          <Flex align="center" justify="space-between">
            <Flex align="center" gap={6}>
              <CodeOutlined style={{ color: '#4F46E5', fontSize: 13 }} />
              <Typography.Text strong style={{ fontSize: 12 }}>
                Custom HTML
              </Typography.Text>
            </Flex>
            <Tag style={{ margin: 0, fontSize: 10 }}>Sanitized on save</Tag>
          </Flex>
          <Typography.Paragraph
            code
            ellipsis={{ rows: 2 }}
            style={{ margin: 0, fontSize: 11, whiteSpace: 'pre-wrap' }}
          >
            {snippet || '<!-- Add HTML in Design Inspector -->'}
          </Typography.Paragraph>
        </Flex>
      );
    }

    default:
      return null;
  }
}
