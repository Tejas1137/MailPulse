'use client';

import { useState } from 'react';
import { useDroppable } from '@dnd-kit/core';
import {
  SortableContext,
  horizontalListSortingStrategy,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Button, Flex, Popconfirm, Space, Tag, Tooltip, Typography } from 'antd';
import {
  ArrowDownOutlined,
  ArrowUpOutlined,
  CopyOutlined,
  DeleteOutlined,
  HolderOutlined,
  MailOutlined,
  PlusOutlined,
  StarOutlined,
} from '@ant-design/icons';
import { TEMPLATE_LIMITS } from '../constants/blockCatalog';
import BlockPreviewRenderer from './BlockPreviewRenderer';

export function makeSectionDndId(sectionId) {
  return `section:${sectionId}`;
}

export function makeColumnDndId(sectionId, columnId) {
  return `column:${sectionId}:${columnId}`;
}

export function makeBlockDndId(sectionId, columnId, blockId) {
  return `block:${sectionId}:${columnId}:${blockId}`;
}

function InsertionLine({ label }) {
  return (
    <Flex align="center" gap={8} style={{ padding: '4px 0', pointerEvents: 'none' }}>
      <div style={{ flex: 1, height: 2, backgroundColor: '#4F46E5', borderRadius: 2 }} />
      <Tag color="processing" style={{ margin: 0, fontSize: 10, lineHeight: '16px' }}>
        {label}
      </Tag>
      <div style={{ flex: 1, height: 2, backgroundColor: '#4F46E5', borderRadius: 2 }} />
    </Flex>
  );
}

function SortableBlockItem({
  sectionId,
  columnId,
  block,
  blockIdx,
  blockCount,
  globalStyles,
  selectedNode,
  readOnly,
  activeDrag,
  overId,
  onSelectNode,
  onMoveBlockStep,
  onDuplicateBlock,
  onDeleteBlock,
}) {
  const [hovered, setHovered] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const dndId = makeBlockDndId(sectionId, columnId, block.id);
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: dndId,
    disabled: readOnly,
    data: {
      kind: 'block',
      sectionId,
      columnId,
      blockId: block.id,
    },
  });

  const isSelected =
    selectedNode?.kind === 'block' &&
    selectedNode?.sectionId === sectionId &&
    selectedNode?.columnId === columnId &&
    selectedNode?.blockId === block.id;

  const isDropTarget =
    overId === dndId &&
    !isDragging &&
    (activeDrag?.kind === 'block' || activeDrag?.kind === 'palette-block');

  const showChrome = isSelected || hovered || confirmOpen;

  return (
    <div
      ref={setNodeRef}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onClick={(event) => {
        event.stopPropagation();
        onSelectNode({
          kind: 'block',
          sectionId,
          columnId,
          blockId: block.id,
        });
      }}
      style={{
        position: 'relative',
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.35 : 1,
        outline: isSelected
          ? '2px solid #4F46E5'
          : hovered
            ? '1px dashed #818CF8'
            : '1px solid transparent',
        outlineOffset: -1,
        cursor: 'pointer',
      }}
    >
      {isDropTarget ? <InsertionLine label="Insert here" /> : null}

      {showChrome && !isDragging ? (
        <Flex
          align="center"
          gap={2}
          onClick={(event) => event.stopPropagation()}
          style={{
            position: 'absolute',
            top: 2,
            right: 4,
            zIndex: 10,
            backgroundColor: isSelected ? '#4F46E5' : '#0F172A',
            borderRadius: 6,
            padding: '2px 4px',
            boxShadow: '0 2px 8px rgba(15, 23, 42, 0.2)',
          }}
        >
          <span
            style={{
              color: '#E0E7FF',
              fontSize: 10,
              fontWeight: 600,
              textTransform: 'uppercase',
              letterSpacing: '0.04em',
              padding: '0 4px',
            }}
          >
            {block.type}
          </span>
          {!readOnly ? (
            <>
              <Tooltip title="Drag to reorder">
                <Button
                  size="small"
                  type="text"
                  icon={<HolderOutlined style={{ color: '#FFFFFF', fontSize: 12 }} />}
                  style={{ width: 22, height: 22, padding: 0, cursor: 'grab', touchAction: 'none' }}
                  aria-label={`Drag to reorder ${block.type} block`}
                  {...attributes}
                  {...listeners}
                />
              </Tooltip>
              {blockIdx > 0 ? (
                <Tooltip title="Move up">
                  <Button
                    size="small"
                    type="text"
                    icon={<ArrowUpOutlined style={{ color: '#FFFFFF', fontSize: 11 }} />}
                    style={{ width: 22, height: 22, padding: 0 }}
                    onClick={() => onMoveBlockStep(sectionId, columnId, block.id, blockIdx - 1)}
                    aria-label="Move block up"
                  />
                </Tooltip>
              ) : null}
              {blockIdx < blockCount - 1 ? (
                <Tooltip title="Move down">
                  <Button
                    size="small"
                    type="text"
                    icon={<ArrowDownOutlined style={{ color: '#FFFFFF', fontSize: 11 }} />}
                    style={{ width: 22, height: 22, padding: 0 }}
                    onClick={() => onMoveBlockStep(sectionId, columnId, block.id, blockIdx + 1)}
                    aria-label="Move block down"
                  />
                </Tooltip>
              ) : null}
              <Tooltip title="Duplicate">
                <Button
                  size="small"
                  type="text"
                  icon={<CopyOutlined style={{ color: '#FFFFFF', fontSize: 11 }} />}
                  style={{ width: 22, height: 22, padding: 0 }}
                  onClick={() => onDuplicateBlock(sectionId, columnId, block.id)}
                  aria-label="Duplicate block"
                />
              </Tooltip>
              <Popconfirm
                title="Delete this block?"
                okText="Delete"
                okButtonProps={{ danger: true }}
                open={confirmOpen}
                onOpenChange={setConfirmOpen}
                onConfirm={() => {
                  setConfirmOpen(false);
                  onDeleteBlock(sectionId, columnId, block.id);
                }}
                onCancel={() => setConfirmOpen(false)}
              >
                <Button
                  size="small"
                  type="text"
                  icon={<DeleteOutlined style={{ color: '#FCA5A5', fontSize: 11 }} />}
                  style={{ width: 22, height: 22, padding: 0 }}
                  aria-label="Delete block"
                />
              </Popconfirm>
            </>
          ) : null}
        </Flex>
      ) : null}

      <BlockPreviewRenderer
        block={block}
        globalStyles={globalStyles}
        isActive={showChrome}
      />
    </div>
  );
}

function SortableColumnItem({
  sectionId,
  column,
  colIdx,
  columnCount,
  globalStyles,
  selectedNode,
  readOnly,
  activeDrag,
  overId,
  isMobileViewport,
  onSelectNode,
  onMoveBlockStep,
  onDuplicateBlock,
  onDeleteColumn,
  onDeleteBlock,
}) {
  const [hovered, setHovered] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const dndId = makeColumnDndId(sectionId, column.id);
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: dndId,
    disabled: readOnly,
    data: {
      kind: 'column',
      sectionId,
      columnId: column.id,
    },
  });

  const blocks = column.blocks || [];
  const blockDndIds = blocks.map((b) => makeBlockDndId(sectionId, column.id, b.id));

  const isSelected =
    selectedNode?.kind === 'column' &&
    selectedNode?.sectionId === sectionId &&
    selectedNode?.columnId === column.id;

  const isBlockDropTarget =
    overId === dndId &&
    (activeDrag?.kind === 'block' || activeDrag?.kind === 'palette-block');

  const isColumnDropTarget =
    overId === dndId &&
    !isDragging &&
    activeDrag?.kind === 'column' &&
    activeDrag?.sectionId === sectionId;

  const verticalAlignStyle =
    column.verticalAlign === 'middle'
      ? 'center'
      : column.verticalAlign === 'bottom'
        ? 'flex-end'
        : 'flex-start';

  const basisStyle = isMobileViewport
    ? '100%'
    : column.width || `${Math.floor(100 / Math.max(1, columnCount))}%`;

  return (
    <div
      ref={setNodeRef}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onClick={(event) => {
        event.stopPropagation();
        onSelectNode({
          kind: 'column',
          sectionId,
          columnId: column.id,
        });
      }}
      style={{
        position: 'relative',
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.4 : 1,
        flex: isMobileViewport ? '1 1 100%' : `1 1 ${basisStyle}`,
        minWidth: isMobileViewport ? '100%' : columnCount > 1 ? 140 : '100%',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: verticalAlignStyle,
        backgroundColor: isBlockDropTarget
          ? '#EEF2FF'
          : column.backgroundColor || 'transparent',
        padding: column.padding || 0,
        outline: isBlockDropTarget || isColumnDropTarget || isSelected
          ? '2px dashed #4F46E5'
          : hovered && columnCount > 1
            ? '1px dashed #CBD5E1'
            : '1px solid transparent',
        outlineOffset: -1,
      }}
    >
      {(isSelected || (hovered && columnCount > 1) || confirmOpen) && !isDragging && !readOnly ? (
        <Flex
          align="center"
          gap={2}
          onClick={(event) => event.stopPropagation()}
          style={{
            position: 'absolute',
            top: -12,
            left: 8,
            zIndex: 8,
            backgroundColor: isSelected ? '#4F46E5' : '#334155',
            borderRadius: 4,
            padding: '1px 4px',
          }}
        >
          {columnCount > 1 ? (
            <Button
              size="small"
              type="text"
              icon={<HolderOutlined style={{ color: '#FFFFFF', fontSize: 10 }} />}
              style={{ width: 18, height: 18, padding: 0, cursor: 'grab', touchAction: 'none' }}
              aria-label={`Drag to reorder column ${colIdx + 1}`}
              {...attributes}
              {...listeners}
            />
          ) : null}
          <span style={{ color: '#FFFFFF', fontSize: 9, fontWeight: 600 }}>
            COL {colIdx + 1} {column.width ? `· ${column.width}` : ''}
          </span>
          {columnCount > 1 ? (
            <Popconfirm
              title="Delete this column?"
              description="All blocks inside this column will be removed."
              okText="Delete"
              okButtonProps={{ danger: true }}
              open={confirmOpen}
              onOpenChange={setConfirmOpen}
              onConfirm={() => {
                setConfirmOpen(false);
                onDeleteColumn(sectionId, column.id);
              }}
              onCancel={() => setConfirmOpen(false)}
            >
              <Button
                size="small"
                type="text"
                icon={<DeleteOutlined style={{ color: '#FCA5A5', fontSize: 10 }} />}
                style={{ width: 18, height: 18, padding: 0 }}
                aria-label="Delete column"
              />
            </Popconfirm>
          ) : null}
        </Flex>
      ) : null}

      <SortableContext items={blockDndIds} strategy={verticalListSortingStrategy}>
        {blocks.length === 0 ? (
          <Flex
            vertical
            align="center"
            justify="center"
            gap={4}
            style={{
              minHeight: 72,
              margin: 8,
              padding: '14px 12px',
              borderRadius: 6,
              border: `1.5px dashed ${isBlockDropTarget ? '#4F46E5' : '#CBD5E1'}`,
              backgroundColor: isBlockDropTarget ? '#EEF2FF' : 'rgba(248, 250, 252, 0.7)',
            }}
          >
            <Typography.Text
              style={{
                fontSize: 12,
                color: isBlockDropTarget ? '#4F46E5' : '#64748B',
                fontWeight: isBlockDropTarget ? 600 : 400,
              }}
            >
              {isBlockDropTarget ? 'Drop block here' : 'Drop content here'}
            </Typography.Text>
          </Flex>
        ) : (
          <div style={{ width: '100%' }}>
            {blocks.map((block, blockIdx) => (
              <SortableBlockItem
                key={block.id}
                sectionId={sectionId}
                columnId={column.id}
                block={block}
                blockIdx={blockIdx}
                blockCount={blocks.length}
                globalStyles={globalStyles}
                selectedNode={selectedNode}
                readOnly={readOnly}
                activeDrag={activeDrag}
                overId={overId}
                onSelectNode={onSelectNode}
                onMoveBlockStep={onMoveBlockStep}
                onDuplicateBlock={onDuplicateBlock}
                onDeleteBlock={onDeleteBlock}
              />
            ))}
            {isBlockDropTarget ? (
              <div style={{ padding: '4px 12px' }}>
                <InsertionLine label="Drop at bottom" />
              </div>
            ) : null}
          </div>
        )}
      </SortableContext>
    </div>
  );
}

function SortableSectionItem({
  section,
  sectionIdx,
  sectionCount,
  globalStyles,
  selectedNode,
  readOnly,
  activeDrag,
  overId,
  isMobileViewport,
  onSelectNode,
  onAddColumn,
  onMoveSectionStep,
  onDuplicateSection,
  onMoveBlockStep,
  onDuplicateBlock,
  onDeleteSection,
  onDeleteColumn,
  onDeleteBlock,
}) {
  const [hovered, setHovered] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const dndId = makeSectionDndId(section.id);
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: dndId,
    disabled: readOnly,
    data: {
      kind: 'section',
      sectionId: section.id,
    },
  });

  const isSelected =
    selectedNode?.kind === 'section' && selectedNode?.sectionId === section.id;

  const isSectionDropTarget =
    overId === dndId &&
    !isDragging &&
    (activeDrag?.kind === 'section' ||
      activeDrag?.kind === 'palette-section' ||
      activeDrag?.kind === 'palette-marketing');

  const columns = section.columns || [];
  const columnDndIds = columns.map((c) => makeColumnDndId(section.id, c.id));
  const showChrome = isSelected || hovered || confirmOpen;

  return (
    <div
      ref={setNodeRef}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onClick={(event) => {
        event.stopPropagation();
        onSelectNode({ kind: 'section', sectionId: section.id });
      }}
      style={{
        position: 'relative',
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.4 : 1,
        backgroundColor: section.backgroundColor || '#FFFFFF',
        padding: section.padding || '16px 0px',
        outline: isSelected
          ? '2px solid #4F46E5'
          : hovered
            ? '1px solid #94A3B8'
            : 'none',
        outlineOffset: -1,
      }}
    >
      {isSectionDropTarget ? (
        <div style={{ padding: '4px 12px' }}>
          <InsertionLine label="Insert section here" />
        </div>
      ) : null}

      {showChrome && !isDragging ? (
        <Flex
          align="center"
          gap={2}
          onClick={(event) => event.stopPropagation()}
          style={{
            position: 'absolute',
            top: -13,
            left: 10,
            zIndex: 12,
            backgroundColor: isSelected ? '#4F46E5' : '#0F172A',
            borderRadius: 6,
            padding: '2px 6px',
            boxShadow: '0 2px 8px rgba(15, 23, 42, 0.22)',
          }}
        >
          {!readOnly ? (
            <Tooltip title="Drag section">
              <Button
                size="small"
                type="text"
                icon={<HolderOutlined style={{ color: '#FFFFFF', fontSize: 11 }} />}
                style={{ width: 20, height: 20, padding: 0, cursor: 'grab', touchAction: 'none' }}
                aria-label={`Drag to reorder section ${sectionIdx + 1}`}
                {...attributes}
                {...listeners}
              />
            </Tooltip>
          ) : null}
          <span
            style={{
              color: '#FFFFFF',
              fontSize: 10,
              fontWeight: 600,
              textTransform: 'uppercase',
              letterSpacing: '0.04em',
              paddingRight: 4,
            }}
          >
            {section.role || 'body'}
          </span>
          {!readOnly ? (
            <>
              <Tooltip title="Add column (max 4)">
                <Button
                  size="small"
                  type="text"
                  icon={<PlusOutlined style={{ color: '#E0E7FF', fontSize: 11 }} />}
                  disabled={columns.length >= TEMPLATE_LIMITS.MAX_COLUMNS_PER_SECTION}
                  style={{ width: 20, height: 20, padding: 0 }}
                  onClick={() => onAddColumn(section.id)}
                  aria-label="Add column"
                />
              </Tooltip>
              {sectionIdx > 0 ? (
                <Tooltip title="Move section up">
                  <Button
                    size="small"
                    type="text"
                    icon={<ArrowUpOutlined style={{ color: '#FFFFFF', fontSize: 11 }} />}
                    style={{ width: 20, height: 20, padding: 0 }}
                    onClick={() => onMoveSectionStep(section.id, sectionIdx - 1)}
                    aria-label="Move section up"
                  />
                </Tooltip>
              ) : null}
              {sectionIdx < sectionCount - 1 ? (
                <Tooltip title="Move section down">
                  <Button
                    size="small"
                    type="text"
                    icon={<ArrowDownOutlined style={{ color: '#FFFFFF', fontSize: 11 }} />}
                    style={{ width: 20, height: 20, padding: 0 }}
                    onClick={() => onMoveSectionStep(section.id, sectionIdx + 1)}
                    aria-label="Move section down"
                  />
                </Tooltip>
              ) : null}
              <Tooltip title="Duplicate section">
                <Button
                  size="small"
                  type="text"
                  icon={<CopyOutlined style={{ color: '#FFFFFF', fontSize: 11 }} />}
                  style={{ width: 20, height: 20, padding: 0 }}
                  onClick={() => onDuplicateSection(section.id)}
                  aria-label="Duplicate section"
                />
              </Tooltip>
              <Popconfirm
                title="Delete this section?"
                description="All columns and blocks inside will be removed."
                okText="Delete"
                okButtonProps={{ danger: true }}
                open={confirmOpen}
                onOpenChange={setConfirmOpen}
                onConfirm={() => {
                  setConfirmOpen(false);
                  onDeleteSection(section.id);
                }}
                onCancel={() => setConfirmOpen(false)}
              >
                <Button
                  size="small"
                  type="text"
                  icon={<DeleteOutlined style={{ color: '#FCA5A5', fontSize: 11 }} />}
                  style={{ width: 20, height: 20, padding: 0 }}
                  aria-label="Delete section"
                />
              </Popconfirm>
            </>
          ) : null}
        </Flex>
      ) : null}

      <SortableContext items={columnDndIds} strategy={horizontalListSortingStrategy}>
        <Flex wrap={isMobileViewport ? 'wrap' : 'nowrap'} align="stretch">
          {columns.map((column, colIdx) => (
            <SortableColumnItem
              key={column.id}
              sectionId={section.id}
              column={column}
              colIdx={colIdx}
              columnCount={columns.length}
              globalStyles={globalStyles}
              selectedNode={selectedNode}
              readOnly={readOnly}
              activeDrag={activeDrag}
              overId={overId}
              isMobileViewport={isMobileViewport}
              onSelectNode={onSelectNode}
              onMoveBlockStep={onMoveBlockStep}
              onDuplicateBlock={onDuplicateBlock}
              onDeleteColumn={onDeleteColumn}
              onDeleteBlock={onDeleteBlock}
            />
          ))}
        </Flex>
      </SortableContext>
    </div>
  );
}

function CanvasEndDropZone({
  activeDrag,
  overId,
  sectionsLength,
  readOnly,
  onAddSection,
  onAddHeroBanner,
}) {
  const { setNodeRef } = useDroppable({
    id: 'canvas-end',
    disabled: readOnly,
    data: { kind: 'canvas-end' },
  });

  const isHighlighted =
    overId === 'canvas-end' &&
    (activeDrag?.kind === 'palette-section' ||
      activeDrag?.kind === 'palette-block' ||
      activeDrag?.kind === 'palette-marketing');

  if (sectionsLength === 0) {
    return (
      <div ref={setNodeRef}>
        <Flex
          vertical
          align="center"
          justify="center"
          gap="middle"
          style={{
            padding: '56px 32px',
            backgroundColor: isHighlighted ? '#EEF2FF' : '#FFFFFF',
            border: `2px dashed ${isHighlighted ? '#4F46E5' : '#CBD5E1'}`,
            borderRadius: 10,
            textAlign: 'center',
          }}
        >
          <Flex
            align="center"
            justify="center"
            style={{
              width: 56,
              height: 56,
              borderRadius: '50%',
              backgroundColor: '#EEF2FF',
              color: '#4F46E5',
              fontSize: 24,
            }}
          >
            <MailOutlined />
          </Flex>
          <Flex vertical gap={4}>
            <Typography.Title level={4} style={{ margin: 0, color: '#0F172A' }}>
              {isHighlighted ? 'Release to drop your content' : 'Start designing your email'}
            </Typography.Title>
            <Typography.Text type="secondary" style={{ maxWidth: 360 }}>
              Drag blocks or marketing sections from Content Studio, or start quickly with one of
              the options below.
            </Typography.Text>
          </Flex>
          {!readOnly ? (
            <Space wrap>
              <Button
                type="primary"
                icon={<StarOutlined />}
                onClick={(event) => {
                  event.stopPropagation();
                  onAddHeroBanner();
                }}
              >
                Insert Hero Banner
              </Button>
              <Button
                icon={<PlusOutlined />}
                onClick={(event) => {
                  event.stopPropagation();
                  onAddSection({ role: 'body', widths: ['100%'] });
                }}
              >
                Add Blank Section
              </Button>
            </Space>
          ) : null}
        </Flex>
      </div>
    );
  }

  if (readOnly) return null;

  return (
    <div ref={setNodeRef} style={{ padding: '14px 16px' }}>
      <Flex
        justify="center"
        align="center"
        style={{
          padding: isHighlighted ? 14 : 6,
          borderRadius: 8,
          backgroundColor: isHighlighted ? '#EEF2FF' : 'transparent',
          border: isHighlighted ? '2px dashed #4F46E5' : '1px dashed transparent',
        }}
      >
        {isHighlighted ? (
          <Tag color="processing" style={{ margin: 0 }}>
            Drop here to append
          </Tag>
        ) : (
          <Button
            size="small"
            type="dashed"
            icon={<PlusOutlined />}
            disabled={sectionsLength >= TEMPLATE_LIMITS.MAX_SECTIONS}
            onClick={(event) => {
              event.stopPropagation();
              onAddSection({ role: 'body', widths: ['100%'] });
            }}
          >
            Add Section
          </Button>
        )}
      </Flex>
    </div>
  );
}

export default function EmailCanvas({
  designJson,
  selectedNode,
  readOnly,
  activeDrag,
  overId,
  canvasViewport = 'desktop',
  zoomLevel = 100,
  onSelectNode,
  onAddSection,
  onAddHeroBanner,
  onAddColumn,
  onMoveSectionStep,
  onDuplicateSection,
  onMoveBlockStep,
  onDuplicateBlock,
  onDeleteSection,
  onDeleteColumn,
  onDeleteBlock,
}) {
  if (!designJson) return null;

  const globalStyles = designJson.globalStyles || {};
  const sections = designJson.sections || [];
  const sectionDndIds = sections.map((s) => makeSectionDndId(s.id));
  const isMobileViewport = canvasViewport === 'mobile';
  const emailWidth = isMobileViewport ? '375px' : globalStyles.contentWidth || '600px';
  const scale = zoomLevel / 100;

  return (
    <div
      onClick={() => onSelectNode({ kind: 'global' })}
      style={{
        backgroundColor: globalStyles.backgroundColor || '#ECEFF4',
        borderRadius: 12,
        border: '1px solid #E2E8F0',
        padding: '28px 20px 64px',
        minHeight: 'calc(100vh - 120px)',
        maxHeight: 'calc(100vh - 108px)',
        overflowY: 'auto',
        overflowX: 'auto',
      }}
    >
      <Flex justify="center">
        <div
          style={{
            width: emailWidth,
            maxWidth: '100%',
            transform: scale !== 1 ? `scale(${scale})` : undefined,
            transformOrigin: 'top center',
            transition: 'width 0.2s ease, transform 0.15s ease',
          }}
        >
          {/* Realistic email sheet */}
          <div
            style={{
              backgroundColor: '#FFFFFF',
              borderRadius: isMobileViewport ? 18 : 6,
              border: isMobileViewport ? '8px solid #1E293B' : '1px solid #E2E8F0',
              boxShadow: '0 10px 30px rgba(15, 23, 42, 0.08)',
              overflow: 'visible',
            }}
          >
            <SortableContext items={sectionDndIds} strategy={verticalListSortingStrategy}>
              {sections.map((section, sectionIdx) => (
                <SortableSectionItem
                  key={section.id}
                  section={section}
                  sectionIdx={sectionIdx}
                  sectionCount={sections.length}
                  globalStyles={globalStyles}
                  selectedNode={selectedNode}
                  readOnly={readOnly}
                  activeDrag={activeDrag}
                  overId={overId}
                  isMobileViewport={isMobileViewport}
                  onSelectNode={onSelectNode}
                  onAddColumn={onAddColumn}
                  onMoveSectionStep={onMoveSectionStep}
                  onDuplicateSection={onDuplicateSection}
                  onMoveBlockStep={onMoveBlockStep}
                  onDuplicateBlock={onDuplicateBlock}
                  onDeleteSection={onDeleteSection}
                  onDeleteColumn={onDeleteColumn}
                  onDeleteBlock={onDeleteBlock}
                />
              ))}
            </SortableContext>

            <CanvasEndDropZone
              activeDrag={activeDrag}
              overId={overId}
              sectionsLength={sections.length}
              readOnly={readOnly}
              onAddSection={onAddSection}
              onAddHeroBanner={onAddHeroBanner}
            />
          </div>
        </div>
      </Flex>
    </div>
  );
}
