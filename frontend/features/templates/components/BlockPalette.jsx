'use client';

import { useMemo, useState } from 'react';
import { useDraggable } from '@dnd-kit/core';
import {
  Divider,
  Empty,
  Flex,
  Input,
  Segmented,
  Tag,
  Typography,
} from 'antd';
import {
  AlignLeftOutlined,
  AppstoreOutlined,
  BlockOutlined,
  BorderBottomOutlined,
  BorderOutlined,
  BorderTopOutlined,
  CodeOutlined,
  ColumnHeightOutlined,
  FontSizeOutlined,
  HolderOutlined,
  InsertRowBelowOutlined,
  LayoutOutlined,
  MessageOutlined,
  MinusOutlined,
  PictureOutlined,
  PlayCircleOutlined,
  SearchOutlined,
  ShareAltOutlined,
  ShopOutlined,
  ShoppingOutlined,
  StarOutlined,
  TagOutlined,
  ThunderboltOutlined,
} from '@ant-design/icons';
import { BLOCK_TYPES, TEMPLATE_LIMITS } from '../constants/blockCatalog';
import {
  MARKETING_COMPOSITE_ITEMS,
  STRUCTURE_STUDIO_ITEMS,
} from '../constants/marketingBlocks';
import { countTotalBlocks } from '../utils/designHelpers';

const ICON_MAP = {
  FontSizeOutlined: <FontSizeOutlined />,
  AlignLeftOutlined: <AlignLeftOutlined />,
  PictureOutlined: <PictureOutlined />,
  BorderOutlined: <BorderOutlined />,
  MinusOutlined: <MinusOutlined />,
  ColumnHeightOutlined: <ColumnHeightOutlined />,
  ShareAltOutlined: <ShareAltOutlined />,
  CodeOutlined: <CodeOutlined />,
  LayoutOutlined: <LayoutOutlined />,
  AppstoreOutlined: <AppstoreOutlined />,
  InsertRowBelowOutlined: <InsertRowBelowOutlined />,
  BlockOutlined: <BlockOutlined />,
  StarOutlined: <StarOutlined />,
  ShoppingOutlined: <ShoppingOutlined />,
  ShopOutlined: <ShopOutlined />,
  ThunderboltOutlined: <ThunderboltOutlined />,
  TagOutlined: <TagOutlined />,
  MessageOutlined: <MessageOutlined />,
  PlayCircleOutlined: <PlayCircleOutlined />,
  BorderTopOutlined: <BorderTopOutlined />,
  BorderBottomOutlined: <BorderBottomOutlined />,
};

const CATEGORY_OPTIONS = [
  { label: 'All', value: 'all' },
  { label: 'Structure', value: 'structure' },
  { label: 'Content', value: 'content' },
  { label: 'Marketing', value: 'marketing' },
];

function StudioTile({ id, dragData, iconKey, label, description, accentBg, accentColor, disabled, onClick }) {
  const [hovered, setHovered] = useState(false);
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id,
    disabled,
    data: dragData,
  });

  return (
    <div
      ref={setNodeRef}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onClick={disabled ? undefined : onClick}
      role="button"
      tabIndex={disabled ? -1 : 0}
      onKeyDown={(event) => {
        if (!disabled && (event.key === 'Enter' || event.key === ' ')) {
          event.preventDefault();
          onClick();
        }
      }}
      aria-label={`Add or drag ${label}`}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        padding: '9px 10px',
        borderRadius: 10,
        backgroundColor: hovered && !disabled ? '#F8FAFC' : '#FFFFFF',
        border: `1px solid ${hovered && !disabled ? '#4F46E5' : '#E2E8F0'}`,
        boxShadow:
          hovered && !disabled
            ? '0 2px 8px rgba(79, 70, 229, 0.12)'
            : '0 1px 2px rgba(15, 23, 42, 0.03)',
        opacity: disabled ? 0.45 : isDragging ? 0.4 : 1,
        cursor: disabled ? 'not-allowed' : isDragging ? 'grabbing' : 'grab',
        touchAction: 'none',
        transition: 'border-color 0.15s ease, box-shadow 0.15s ease, background-color 0.15s ease',
      }}
      {...attributes}
      {...listeners}
    >
      <Flex
        align="center"
        justify="center"
        style={{
          width: 34,
          height: 34,
          minWidth: 34,
          borderRadius: 8,
          backgroundColor: accentBg,
          color: accentColor,
          fontSize: 16,
        }}
      >
        {ICON_MAP[iconKey]}
      </Flex>
      <Flex vertical gap={0} style={{ flex: 1, minWidth: 0 }}>
        <Typography.Text strong ellipsis style={{ fontSize: 13, lineHeight: '17px' }}>
          {label}
        </Typography.Text>
        <Typography.Text
          type="secondary"
          ellipsis
          style={{ fontSize: 11, lineHeight: '14px' }}
        >
          {description}
        </Typography.Text>
      </Flex>
      {!disabled && hovered ? (
        <HolderOutlined style={{ fontSize: 12, color: '#94A3B8' }} />
      ) : null}
    </div>
  );
}

export default function BlockPalette({
  designJson,
  readOnly,
  onAddBlock,
  onAddSection,
  onAddCompositeSection,
}) {
  const [activeCategory, setActiveCategory] = useState('all');
  const [query, setQuery] = useState('');

  const sectionCount = designJson?.sections?.length || 0;
  const totalBlocks = countTotalBlocks(designJson);
  const blocksFull = totalBlocks >= TEMPLATE_LIMITS.MAX_TOTAL_BLOCKS;
  const sectionsFull = sectionCount >= TEMPLATE_LIMITS.MAX_SECTIONS;

  const normalizedQuery = query.trim().toLowerCase();

  const matches = (label, description) => {
    if (!normalizedQuery) return true;
    return (
      label.toLowerCase().includes(normalizedQuery) ||
      (description || '').toLowerCase().includes(normalizedQuery)
    );
  };

  const structureItems = useMemo(
    () => STRUCTURE_STUDIO_ITEMS.filter((i) => matches(i.label, i.description)),
    [normalizedQuery],
  );

  // Content items (existing 7 core content blocks; Social Links appears in Marketing for clarity)
  const contentItems = useMemo(
    () =>
      BLOCK_TYPES.filter(
        (i) => i.type !== 'social' && matches(i.label, i.description),
      ),
    [normalizedQuery],
  );

  const socialBlock = useMemo(
    () => BLOCK_TYPES.find((i) => i.type === 'social'),
    [],
  );

  const marketingItems = useMemo(() => {
    const list = MARKETING_COMPOSITE_ITEMS.map((item) => ({
      ...item,
      isComposite: true,
    }));
    if (socialBlock) {
      list.splice(6, 0, {
        key: 'social-links-block',
        label: 'Social Links',
        description: 'Social profile icons & links',
        iconKey: socialBlock.iconKey,
        isComposite: false,
        blockType: 'social',
      });
    }
    return list.filter((i) => matches(i.label, i.description));
  }, [normalizedQuery, socialBlock]);

  const showStructure = activeCategory === 'all' || activeCategory === 'structure';
  const showContent = activeCategory === 'all' || activeCategory === 'content';
  const showMarketing = activeCategory === 'all' || activeCategory === 'marketing';

  const hasAnyResults =
    (showStructure && structureItems.length > 0) ||
    (showContent && contentItems.length > 0) ||
    (showMarketing && marketingItems.length > 0);

  return (
    <Flex
      vertical
      style={{
        backgroundColor: '#FFFFFF',
        border: '1px solid #E2E8F0',
        borderRadius: 12,
        overflow: 'hidden',
      }}
    >
      {/* Header */}
      <Flex
        vertical
        gap="small"
        style={{
          padding: '14px 14px 12px',
          borderBottom: '1px solid #E2E8F0',
          backgroundColor: '#FFFFFF',
        }}
      >
        <Flex align="center" justify="space-between">
          <Typography.Text strong style={{ fontSize: 14, color: '#0F172A' }}>
            Content Studio
          </Typography.Text>
          <Tag style={{ margin: 0, fontSize: 11 }}>
            {totalBlocks}/{TEMPLATE_LIMITS.MAX_TOTAL_BLOCKS}
          </Tag>
        </Flex>

        <Input
          allowClear
          size="small"
          prefix={<SearchOutlined style={{ color: '#94A3B8' }} />}
          placeholder="Search blocks or sections..."
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />

        <Segmented
          block
          size="small"
          value={activeCategory}
          options={CATEGORY_OPTIONS}
          onChange={setActiveCategory}
        />
      </Flex>

      {/* Scrollable catalog */}
      <Flex
        vertical
        gap="middle"
        style={{
          padding: 12,
          overflowY: 'auto',
          maxHeight: 'calc(100vh - 250px)',
        }}
      >
        {!hasAnyResults ? (
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description={`No blocks match "${query.trim()}"`}
          />
        ) : null}

        {showStructure && structureItems.length > 0 ? (
          <Flex vertical gap={8}>
            <Flex align="center" justify="space-between">
              <Typography.Text
                strong
                style={{
                  fontSize: 11,
                  letterSpacing: '0.06em',
                  color: '#64748B',
                  textTransform: 'uppercase',
                }}
              >
                Structure
              </Typography.Text>
              <Typography.Text type="secondary" style={{ fontSize: 11 }}>
                {sectionCount}/{TEMPLATE_LIMITS.MAX_SECTIONS} rows
              </Typography.Text>
            </Flex>
            <Flex vertical gap={6}>
              {structureItems.map((item) => (
                <StudioTile
                  key={item.key}
                  id={`palette-section:${item.key}`}
                  dragData={{
                    kind: 'palette-section',
                    role: item.role,
                    widths: item.widths,
                    backgroundColor: item.backgroundColor,
                    padding: item.padding,
                    label: item.label,
                  }}
                  iconKey={item.iconKey}
                  label={item.label}
                  description={item.description}
                  accentBg="#F1F5F9"
                  accentColor="#334155"
                  disabled={readOnly || sectionsFull}
                  onClick={() =>
                    onAddSection({
                      role: item.role,
                      widths: item.widths,
                      backgroundColor: item.backgroundColor,
                      padding: item.padding,
                    })
                  }
                />
              ))}
            </Flex>
          </Flex>
        ) : null}

        {showStructure && showContent && structureItems.length > 0 && contentItems.length > 0 ? (
          <Divider style={{ margin: '2px 0' }} />
        ) : null}

        {showContent && contentItems.length > 0 ? (
          <Flex vertical gap={8}>
            <Typography.Text
              strong
              style={{
                fontSize: 11,
                letterSpacing: '0.06em',
                color: '#64748B',
                textTransform: 'uppercase',
              }}
            >
              Content
            </Typography.Text>
            <Flex vertical gap={6}>
              {contentItems.map((item) => (
                <StudioTile
                  key={item.type}
                  id={`palette-block:${item.type}`}
                  dragData={{
                    kind: 'palette-block',
                    blockType: item.type,
                  }}
                  iconKey={item.iconKey}
                  label={item.label}
                  description={item.description}
                  accentBg="#EEF2FF"
                  accentColor="#4F46E5"
                  disabled={readOnly || blocksFull}
                  onClick={() => onAddBlock(item.type)}
                />
              ))}
            </Flex>
          </Flex>
        ) : null}

        {(showStructure || showContent) && showMarketing && marketingItems.length > 0 ? (
          <Divider style={{ margin: '2px 0' }} />
        ) : null}

        {showMarketing && marketingItems.length > 0 ? (
          <Flex vertical gap={8}>
            <Typography.Text
              strong
              style={{
                fontSize: 11,
                letterSpacing: '0.06em',
                color: '#64748B',
                textTransform: 'uppercase',
              }}
            >
              Marketing Blocks
            </Typography.Text>
            <Flex vertical gap={6}>
              {marketingItems.map((item) =>
                item.isComposite ? (
                  <StudioTile
                    key={item.key}
                    id={`palette-marketing:${item.key}`}
                    dragData={{
                      kind: 'palette-marketing',
                      marketingKey: item.key,
                      label: item.label,
                    }}
                    iconKey={item.iconKey}
                    label={item.label}
                    description={item.description}
                    accentBg="#ECFDF5"
                    accentColor="#059669"
                    disabled={readOnly || sectionsFull || blocksFull}
                    onClick={() => onAddCompositeSection(item.buildSection())}
                  />
                ) : (
                  <StudioTile
                    key={item.key}
                    id={`palette-block:${item.blockType}`}
                    dragData={{
                      kind: 'palette-block',
                      blockType: item.blockType,
                    }}
                    iconKey={item.iconKey}
                    label={item.label}
                    description={item.description}
                    accentBg="#ECFDF5"
                    accentColor="#059669"
                    disabled={readOnly || blocksFull}
                    onClick={() => onAddBlock(item.blockType)}
                  />
                ),
              )}
            </Flex>
          </Flex>
        ) : null}
      </Flex>

      {/* Footer hint */}
      <Flex
        align="center"
        justify="center"
        style={{
          padding: '8px 12px',
          borderTop: '1px solid #E2E8F0',
          backgroundColor: '#F8FAFC',
        }}
      >
        <Typography.Text type="secondary" style={{ fontSize: 11 }}>
          Click or drag any item onto the canvas
        </Typography.Text>
      </Flex>
    </Flex>
  );
}
