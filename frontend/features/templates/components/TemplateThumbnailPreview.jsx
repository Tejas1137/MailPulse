'use client';

import { Flex, Tag, Typography } from 'antd';
import {
  CalendarOutlined,
  CheckCircleOutlined,
  GiftOutlined,
  MailOutlined,
  PlusOutlined,
  RocketOutlined,
} from '@ant-design/icons';

function Bar({ width = '100%', height = 6, color = '#CBD5E1', radius = 3 }) {
  return (
    <div
      style={{
        width,
        height,
        borderRadius: radius,
        backgroundColor: color,
      }}
    />
  );
}

function Sheet({ children, compact = false }) {
  return (
    <Flex
      vertical
      style={{
        width: '100%',
        maxWidth: compact ? 180 : 220,
        backgroundColor: '#FFFFFF',
        borderRadius: 6,
        overflow: 'hidden',
        border: '1px solid #E2E8F0',
        boxShadow: '0 2px 8px rgba(15, 23, 42, 0.06)',
      }}
    >
      {children}
    </Flex>
  );
}

function BlueprintMiniature({ blueprintKey, compact }) {
  switch (blueprintKey) {
    case 'blank':
      return (
        <Flex
          vertical
          align="center"
          justify="center"
          gap={6}
          style={{
            width: '100%',
            maxWidth: compact ? 180 : 220,
            height: compact ? 112 : 140,
            backgroundColor: '#FFFFFF',
            borderRadius: 6,
            border: '1.5px dashed #94A3B8',
          }}
        >
          <PlusOutlined style={{ fontSize: 18, color: '#4F46E5' }} />
          <Typography.Text type="secondary" style={{ fontSize: 11 }}>
            Empty Canvas
          </Typography.Text>
        </Flex>
      );

    case 'announcement':
      return (
        <Sheet compact={compact}>
          <Flex align="center" justify="center" style={{ backgroundColor: '#0F172A', padding: '8px 10px' }}>
            <Bar width="55%" height={6} color="#FFFFFF" />
          </Flex>
          <Flex vertical gap={6} style={{ padding: '12px 14px' }}>
            <Bar width="78%" height={9} color="#0F172A" />
            <Bar width="100%" height={5} color="#CBD5E1" />
            <Bar width="88%" height={5} color="#CBD5E1" />
            <Bar width="42%" height={14} color="#4F46E5" radius={4} />
          </Flex>
          <Flex justify="center" style={{ backgroundColor: '#F8FAFC', padding: '8px 14px', borderTop: '1px solid #E2E8F0' }}>
            <Bar width="60%" height={4} color="#CBD5E1" />
          </Flex>
        </Sheet>
      );

    case 'two-column-newsletter':
      return (
        <Sheet compact={compact}>
          <Flex vertical align="center" gap={4} style={{ backgroundColor: '#4F46E5', padding: '10px 12px' }}>
            <Bar width="60%" height={8} color="#FFFFFF" />
            <Bar width="80%" height={4} color="#C7D2FE" />
          </Flex>
          <Flex gap={8} style={{ padding: '12px 12px' }}>
            <Flex vertical gap={5} style={{ flex: 1 }}>
              <Bar width="100%" height={20} color="#EEF2FF" radius={4} />
              <Bar width="85%" height={6} color="#0F172A" />
              <Bar width="100%" height={4} color="#CBD5E1" />
              <Bar width="60%" height={10} color="#4F46E5" radius={3} />
            </Flex>
            <Flex vertical gap={5} style={{ flex: 1 }}>
              <Bar width="100%" height={20} color="#F1F5F9" radius={4} />
              <Bar width="80%" height={6} color="#0F172A" />
              <Bar width="100%" height={4} color="#CBD5E1" />
              <Bar width="60%" height={10} color="#0F172A" radius={3} />
            </Flex>
          </Flex>
          <Flex justify="center" gap={6} style={{ backgroundColor: '#F8FAFC', padding: '7px 12px', borderTop: '1px solid #E2E8F0' }}>
            <Bar width={10} height={10} color="#94A3B8" radius={5} />
            <Bar width={10} height={10} color="#94A3B8" radius={5} />
          </Flex>
        </Sheet>
      );

    case 'promotion':
      return (
        <Sheet compact={compact}>
          <Flex vertical align="center" gap={6} style={{ backgroundColor: '#1E293B', padding: '14px 12px' }}>
            <Tag color="geekblue" style={{ margin: 0, fontSize: 9, lineHeight: '14px' }}>
              <GiftOutlined /> 25% OFF
            </Tag>
            <Bar width="82%" height={9} color="#FFFFFF" />
            <Bar width="68%" height={4} color="#94A3B8" />
            <Bar width="46%" height={14} color="#4F46E5" radius={4} />
          </Flex>
          <Flex vertical align="center" gap={4} style={{ padding: '10px 14px' }}>
            <Bar width="85%" height={4} color="#CBD5E1" />
            <Bar width="60%" height={4} color="#CBD5E1" />
          </Flex>
        </Sheet>
      );

    case 'product-launch':
      return (
        <Sheet compact={compact}>
          <Flex vertical gap={5} style={{ padding: '12px 14px' }}>
            <Flex align="center" gap={4}>
              <RocketOutlined style={{ fontSize: 10, color: '#4F46E5' }} />
              <Bar width="38%" height={4} color="#4F46E5" />
            </Flex>
            <Bar width="82%" height={9} color="#0F172A" />
            <Bar width="95%" height={4} color="#CBD5E1" />
            <Bar width="46%" height={13} color="#0F172A" radius={4} />
          </Flex>
          <Flex gap={8} style={{ backgroundColor: '#F8FAFC', padding: '10px 14px', borderTop: '1px solid #E2E8F0' }}>
            <Flex vertical gap={4} style={{ flex: 1 }}>
              <Bar width="75%" height={5} color="#0F172A" />
              <Bar width="100%" height={4} color="#CBD5E1" />
            </Flex>
            <Flex vertical gap={4} style={{ flex: 1 }}>
              <Bar width="70%" height={5} color="#0F172A" />
              <Bar width="100%" height={4} color="#CBD5E1" />
            </Flex>
          </Flex>
        </Sheet>
      );

    case 'welcome':
      return (
        <Sheet compact={compact}>
          <Flex vertical align="center" gap={6} style={{ padding: '16px 14px' }}>
            <CheckCircleOutlined style={{ fontSize: 18, color: '#16A34A' }} />
            <Bar width="72%" height={8} color="#0F172A" />
            <Bar width="92%" height={4} color="#CBD5E1" />
            <Bar width="76%" height={4} color="#CBD5E1" />
            <Bar width="48%" height={14} color="#16A34A" radius={4} />
            <Bar width="36%" height={3} color="#94A3B8" />
          </Flex>
        </Sheet>
      );

    case 'event':
      return (
        <Sheet compact={compact}>
          <Flex vertical align="center" gap={5} style={{ backgroundColor: '#0F172A', padding: '12px 12px' }}>
            <CalendarOutlined style={{ fontSize: 14, color: '#93C5FD' }} />
            <Bar width="76%" height={8} color="#FFFFFF" />
          </Flex>
          <Flex vertical align="center" gap={5} style={{ padding: '11px 14px' }}>
            <Bar width="65%" height={5} color="#334155" />
            <Bar width="84%" height={4} color="#CBD5E1" />
            <Bar width="50%" height={14} color="#4F46E5" radius={4} />
          </Flex>
        </Sheet>
      );

    default:
      return null;
  }
}

export function SavedTemplatePreview({ template, statusMeta }) {
  const safeUrl =
    typeof template?.thumbnailUrl === 'string' && /^https?:\/\//i.test(template.thumbnailUrl.trim())
      ? template.thumbnailUrl.trim()
      : null;

  return (
    <Flex
      vertical
      align="center"
      justify="center"
      style={{
        position: 'relative',
        backgroundColor: '#F1F5F9',
        padding: '18px 16px 14px',
        minHeight: 158,
        borderBottom: '1px solid #E2E8F0',
      }}
    >
      <div style={{ position: 'absolute', top: 10, right: 10 }}>
        <Tag color={statusMeta.color} style={{ margin: 0 }}>
          {statusMeta.label}
        </Tag>
      </div>

      {safeUrl ? (
        <img
          src={safeUrl}
          alt={template.name || 'Template preview'}
          style={{
            width: '100%',
            maxHeight: 126,
            objectFit: 'cover',
            borderRadius: 6,
            border: '1px solid #E2E8F0',
          }}
        />
      ) : (
        <Sheet compact>
          <Flex
            align="center"
            justify="space-between"
            style={{ backgroundColor: '#0F172A', padding: '7px 10px' }}
          >
            <MailOutlined style={{ fontSize: 10, color: '#A5B4FC' }} />
            <Bar width="55%" height={4} color="#E2E8F0" />
          </Flex>
          <Flex vertical gap={6} style={{ padding: '10px 12px' }}>
            <Typography.Text
              strong
              ellipsis
              style={{ fontSize: 11, color: '#0F172A', lineHeight: '14px' }}
            >
              {template.subject || template.name || 'Untitled email'}
            </Typography.Text>
            <Bar width="100%" height={4} color="#CBD5E1" />
            <Bar width="84%" height={4} color="#CBD5E1" />
            <Flex justify="space-between" align="center" style={{ paddingTop: 2 }}>
              <Bar width="42%" height={12} color="#4F46E5" radius={3} />
              <Bar width="22%" height={4} color="#E2E8F0" />
            </Flex>
          </Flex>
        </Sheet>
      )}
    </Flex>
  );
}

export default function TemplateThumbnailPreview({ blueprintKey, compact = false }) {
  return (
    <Flex
      align="center"
      justify="center"
      style={{
        backgroundColor: '#F1F5F9',
        padding: compact ? '14px 12px' : '18px 14px',
        minHeight: compact ? 140 : 172,
        borderBottom: '1px solid #E2E8F0',
      }}
    >
      <BlueprintMiniature blueprintKey={blueprintKey} compact={compact} />
    </Flex>
  );
}
