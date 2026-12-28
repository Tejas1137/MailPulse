import { TEMPLATE_LIMITS } from '../constants/blockCatalog';

let localIdCounter = 0;

export function createNodeId(prefix = 'node') {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return `${prefix}-${globalThis.crypto.randomUUID().slice(0, 8)}`;
  }
  localIdCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${localIdCounter}`;
}

export function cloneDesign(designJson) {
  if (typeof globalThis.structuredClone === 'function') {
    return globalThis.structuredClone(designJson);
  }
  return JSON.parse(JSON.stringify(designJson));
}

export function normalizeHexColor(value, fallback = '#000000') {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed === 'transparent') return 'transparent';
    if (/^#[0-9a-fA-F]{3,8}$/.test(trimmed)) return trimmed;
  }
  if (value && typeof value.toHexString === 'function') {
    return value.toHexString();
  }
  return fallback;
}

export function createDefaultGlobalStyles() {
  return {
    backgroundColor: '#F5F7FB',
    contentWidth: '600px',
    fontFamily: 'Arial, Helvetica, sans-serif',
    textColor: '#334155',
    linkColor: '#4F46E5',
  };
}

export function createDefaultBlock(type) {
  switch (type) {
    case 'heading':
      return {
        id: createNodeId('blk'),
        type: 'heading',
        text: 'Add your heading here',
        level: 'h2',
        color: '#0F172A',
        fontSize: '24px',
        fontWeight: '700',
        align: 'left',
        padding: '12px 24px',
      };
    case 'text':
      return {
        id: createNodeId('blk'),
        type: 'text',
        content: 'Write your message here. Keep paragraphs concise and easy to scan.',
        color: '#334155',
        fontSize: '14px',
        lineHeight: '1.6',
        align: 'left',
        padding: '10px 24px',
      };
    case 'image':
      return {
        id: createNodeId('blk'),
        type: 'image',
        src: 'https://via.placeholder.com/600x240.png?text=Your+Image',
        alt: 'Email banner image',
        align: 'center',
        borderRadius: '0px',
        padding: '12px 24px',
      };
    case 'button':
      return {
        id: createNodeId('blk'),
        type: 'button',
        label: 'Learn More',
        href: 'https://example.com',
        backgroundColor: '#4F46E5',
        color: '#FFFFFF',
        borderRadius: '8px',
        fontSize: '14px',
        align: 'center',
        innerPadding: '12px 24px',
        padding: '16px 24px',
      };
    case 'divider':
      return {
        id: createNodeId('blk'),
        type: 'divider',
        color: '#E2E8F0',
        borderWidth: '1px',
        borderStyle: 'solid',
        width: '100%',
        padding: '12px 24px',
      };
    case 'spacer':
      return {
        id: createNodeId('blk'),
        type: 'spacer',
        height: '24px',
      };
    case 'social':
      return {
        id: createNodeId('blk'),
        type: 'social',
        align: 'center',
        iconSize: '24px',
        padding: '12px 24px',
        links: [
          { network: 'linkedin', url: 'https://linkedin.com', label: 'LinkedIn' },
          { network: 'web', url: 'https://example.com', label: 'Website' },
        ],
      };
    case 'html':
      return {
        id: createNodeId('blk'),
        type: 'html',
        content: '<p>Custom email HTML block.</p>',
      };
    default:
      return null;
  }
}

export function createDefaultColumn(width = '100%') {
  return {
    id: createNodeId('col'),
    width,
    blocks: [],
  };
}

export function createDefaultSection({ role = 'body', widths = ['100%'] } = {}) {
  return {
    id: createNodeId('sec'),
    role,
    backgroundColor: '#FFFFFF',
    padding: '20px 0px',
    columns: widths.map((width) => createDefaultColumn(width)),
  };
}

export function countTotalBlocks(designJson) {
  if (!designJson || !Array.isArray(designJson.sections)) {
    return 0;
  }
  let total = 0;
  for (const section of designJson.sections) {
    if (!Array.isArray(section.columns)) continue;
    for (const column of section.columns) {
      if (Array.isArray(column.blocks)) {
        total += column.blocks.length;
      }
    }
  }
  return total;
}

export function findSelectedNode(designJson, selectedNode) {
  if (!designJson || !selectedNode || selectedNode.kind === 'global') {
    return { kind: 'global', node: designJson?.globalStyles || null };
  }

  const section = designJson.sections?.find((item) => item.id === selectedNode.sectionId) || null;
  if (!section) {
    return { kind: 'global', node: designJson?.globalStyles || null };
  }

  if (selectedNode.kind === 'section') {
    return { kind: 'section', section, node: section };
  }

  const column = section.columns?.find((item) => item.id === selectedNode.columnId) || null;
  if (!column) {
    return { kind: 'section', section, node: section };
  }

  if (selectedNode.kind === 'column') {
    return { kind: 'column', section, column, node: column };
  }

  const block = column.blocks?.find((item) => item.id === selectedNode.blockId) || null;
  if (!block) {
    return { kind: 'column', section, column, node: column };
  }

  return { kind: 'block', section, column, block, node: block };
}

export function resolveTargetColumn(designJson, selectedNode) {
  if (!designJson?.sections?.length) {
    return null;
  }

  if (selectedNode?.sectionId) {
    const section = designJson.sections.find((s) => s.id === selectedNode.sectionId);
    if (section) {
      if (selectedNode.columnId) {
        const column = section.columns?.find((c) => c.id === selectedNode.columnId);
        if (column) return { sectionId: section.id, columnId: column.id };
      }
      if (section.columns?.[0]) {
        return { sectionId: section.id, columnId: section.columns[0].id };
      }
    }
  }

  const firstSection = designJson.sections[0];
  if (firstSection?.columns?.[0]) {
    return { sectionId: firstSection.id, columnId: firstSection.columns[0].id };
  }

  return null;
}

export function normalizeDesignJson(rawDesign) {
  if (!rawDesign || typeof rawDesign !== 'object') {
    return {
      schemaVersion: TEMPLATE_LIMITS.SCHEMA_VERSION,
      globalStyles: createDefaultGlobalStyles(),
      sections: [createDefaultSection()],
    };
  }

  const cloned = cloneDesign(rawDesign);
  return {
    schemaVersion: cloned.schemaVersion || TEMPLATE_LIMITS.SCHEMA_VERSION,
    globalStyles: {
      ...createDefaultGlobalStyles(),
      ...(cloned.globalStyles || {}),
    },
    sections: Array.isArray(cloned.sections) ? cloned.sections : [],
  };
}

/**
 * Strips empty optional fields so the payload passes backend strict Zod checks cleanly.
 */
export function cleanDesignForSave(designJson) {
  const globalStyles = {
    backgroundColor: designJson.globalStyles?.backgroundColor || '#F5F7FB',
    contentWidth: designJson.globalStyles?.contentWidth || '600px',
    fontFamily: designJson.globalStyles?.fontFamily || 'Arial, Helvetica, sans-serif',
    textColor: designJson.globalStyles?.textColor || '#334155',
    linkColor: designJson.globalStyles?.linkColor || '#4F46E5',
  };

  const sections = (designJson.sections || []).map((section) => ({
    id: section.id,
    role: section.role || 'body',
    backgroundColor: section.backgroundColor || '#FFFFFF',
    padding: section.padding || '16px 0px',
    columns: (section.columns || []).map((column) => {
      const cleanedCol = {
        id: column.id,
        blocks: (column.blocks || []).map((block) => cleanBlockForSave(block)),
      };
      if (column.width && String(column.width).trim()) {
        cleanedCol.width = String(column.width).trim();
      }
      if (column.backgroundColor && String(column.backgroundColor).trim()) {
        cleanedCol.backgroundColor = String(column.backgroundColor).trim();
      }
      if (column.padding && String(column.padding).trim()) {
        cleanedCol.padding = String(column.padding).trim();
      }
      if (column.verticalAlign) {
        cleanedCol.verticalAlign = column.verticalAlign;
      }
      return cleanedCol;
    }),
  }));

  return {
    schemaVersion: TEMPLATE_LIMITS.SCHEMA_VERSION,
    globalStyles,
    sections,
  };
}

function cleanBlockForSave(block) {
  switch (block.type) {
    case 'heading':
      return {
        id: block.id,
        type: 'heading',
        text: block.text ?? '',
        level: block.level || 'h2',
        color: block.color || '#0F172A',
        fontSize: block.fontSize || '24px',
        fontWeight: String(block.fontWeight || '700'),
        align: block.align || 'left',
        padding: block.padding || '12px 24px',
      };
    case 'text':
      return {
        id: block.id,
        type: 'text',
        content: block.content ?? '',
        color: block.color || '#334155',
        fontSize: block.fontSize || '14px',
        lineHeight: String(block.lineHeight || '1.6'),
        align: block.align || 'left',
        padding: block.padding || '10px 24px',
      };
    case 'image': {
      const cleaned = {
        id: block.id,
        type: 'image',
        src: (block.src || '').trim(),
        alt: block.alt ?? '',
        align: block.align || 'center',
        borderRadius: block.borderRadius || '0px',
        padding: block.padding || '12px 24px',
      };
      if (block.href && String(block.href).trim()) {
        cleaned.href = String(block.href).trim();
      }
      if (block.width && String(block.width).trim()) {
        cleaned.width = String(block.width).trim();
      }
      return cleaned;
    }
    case 'button':
      return {
        id: block.id,
        type: 'button',
        label: (block.label || '').trim(),
        href: (block.href || '').trim(),
        backgroundColor: block.backgroundColor || '#4F46E5',
        color: block.color || '#FFFFFF',
        borderRadius: block.borderRadius || '8px',
        fontSize: block.fontSize || '14px',
        align: block.align || 'center',
        innerPadding: block.innerPadding || '12px 24px',
        padding: block.padding || '16px 24px',
      };
    case 'divider':
      return {
        id: block.id,
        type: 'divider',
        color: block.color || '#E2E8F0',
        borderWidth: block.borderWidth || '1px',
        borderStyle: block.borderStyle || 'solid',
        width: block.width || '100%',
        padding: block.padding || '12px 24px',
      };
    case 'spacer':
      return {
        id: block.id,
        type: 'spacer',
        height: block.height || '24px',
      };
    case 'social':
      return {
        id: block.id,
        type: 'social',
        align: block.align || 'center',
        iconSize: block.iconSize || '24px',
        padding: block.padding || '12px 24px',
        links: (block.links || []).map((link) => {
          const item = {
            network: link.network || 'web',
            url: (link.url || '').trim(),
          };
          if (link.label && String(link.label).trim()) {
            item.label = String(link.label).trim();
          }
          return item;
        }),
      };
    case 'html':
      // Strict backend schema allows ONLY id, type, content on html blocks.
      return {
        id: block.id,
        type: 'html',
        content: block.content ?? '',
      };
    default:
      return block;
  }
}

export function getDesignByteSize(designJson) {
  const serialized = JSON.stringify(designJson);
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(serialized).length;
  }
  return serialized.length;
}

/**
 * Pure immutable array reorder helper (mirrors @dnd-kit arrayMove).
 */
export function arrayMoveImmutable(items, fromIndex, toIndex) {
  if (
    !Array.isArray(items) ||
    fromIndex < 0 ||
    fromIndex >= items.length ||
    toIndex < 0 ||
    toIndex >= items.length ||
    fromIndex === toIndex
  ) {
    return items;
  }
  const next = items.slice();
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}

/**
 * Moves a section to targetIndex inside designJson. Returns { ok, designJson, reason? }.
 */
export function moveSectionInDesign(designJson, sectionId, targetIndex) {
  if (!designJson?.sections) {
    return { ok: false, reason: 'invalid' };
  }
  const fromIndex = designJson.sections.findIndex((s) => s.id === sectionId);
  if (fromIndex === -1) {
    return { ok: false, reason: 'not-found' };
  }
  const clampedTarget = Math.max(0, Math.min(targetIndex, designJson.sections.length - 1));
  if (fromIndex === clampedTarget) {
    return { ok: false, reason: 'no-op' };
  }

  const nextDesign = cloneDesign(designJson);
  nextDesign.sections = arrayMoveImmutable(nextDesign.sections, fromIndex, clampedTarget);
  return { ok: true, designJson: nextDesign };
}

/**
 * Reorders a column within its parent section ONLY. Rejects cross-section moves.
 */
export function moveColumnInDesign(designJson, sectionId, columnId, targetIndex) {
  if (!designJson?.sections) {
    return { ok: false, reason: 'invalid' };
  }
  const section = designJson.sections.find((s) => s.id === sectionId);
  if (!section || !Array.isArray(section.columns)) {
    return { ok: false, reason: 'not-found' };
  }
  const fromIndex = section.columns.findIndex((c) => c.id === columnId);
  if (fromIndex === -1) {
    return { ok: false, reason: 'not-found' };
  }
  const clampedTarget = Math.max(0, Math.min(targetIndex, section.columns.length - 1));
  if (fromIndex === clampedTarget) {
    return { ok: false, reason: 'no-op' };
  }

  const nextDesign = cloneDesign(designJson);
  const nextSection = nextDesign.sections.find((s) => s.id === sectionId);
  nextSection.columns = arrayMoveImmutable(nextSection.columns, fromIndex, clampedTarget);
  return { ok: true, designJson: nextDesign };
}

/**
 * Inserts a new block from the palette with a fresh unique ID at target { sectionId, columnId, index }.
 * If target is null and the canvas is empty, creates a default 1-column section.
 */
export function insertBlockAtInDesign(designJson, blockType, target = null) {
  if (!designJson) {
    return { ok: false, reason: 'invalid' };
  }
  const newBlock = createDefaultBlock(blockType);
  if (!newBlock) {
    return { ok: false, reason: 'invalid-block-type' };
  }
  if (countTotalBlocks(designJson) >= TEMPLATE_LIMITS.MAX_TOTAL_BLOCKS) {
    return {
      ok: false,
      reason: 'limit',
      message: `Template cannot exceed ${TEMPLATE_LIMITS.MAX_TOTAL_BLOCKS} total blocks.`,
    };
  }

  const nextDesign = cloneDesign(designJson);
  let resolvedSectionId = target?.sectionId || null;
  let resolvedColumnId = target?.columnId || null;

  if (!resolvedSectionId || !resolvedColumnId) {
    if (nextDesign.sections.length === 0) {
      if (nextDesign.sections.length >= TEMPLATE_LIMITS.MAX_SECTIONS) {
        return {
          ok: false,
          reason: 'limit',
          message: `Maximum of ${TEMPLATE_LIMITS.MAX_SECTIONS} sections reached.`,
        };
      }
      const createdSection = createDefaultSection({ role: 'body', widths: ['100%'] });
      nextDesign.sections.push(createdSection);
      resolvedSectionId = createdSection.id;
      resolvedColumnId = createdSection.columns[0].id;
    } else {
      const firstSection = nextDesign.sections[0];
      if (!firstSection?.columns?.[0]) {
        return { ok: false, reason: 'invalid-target' };
      }
      resolvedSectionId = firstSection.id;
      resolvedColumnId = firstSection.columns[0].id;
    }
  }

  const section = nextDesign.sections.find((s) => s.id === resolvedSectionId);
  const column = section?.columns?.find((c) => c.id === resolvedColumnId);
  if (!column) {
    return { ok: false, reason: 'invalid-target' };
  }
  if (column.blocks.length >= TEMPLATE_LIMITS.MAX_BLOCKS_PER_COLUMN) {
    return {
      ok: false,
      reason: 'limit',
      message: `A column can hold at most ${TEMPLATE_LIMITS.MAX_BLOCKS_PER_COLUMN} blocks.`,
    };
  }

  const insertIndex =
    typeof target?.index === 'number'
      ? Math.max(0, Math.min(target.index, column.blocks.length))
      : column.blocks.length;

  column.blocks.splice(insertIndex, 0, newBlock);

  return {
    ok: true,
    designJson: nextDesign,
    sectionId: resolvedSectionId,
    columnId: resolvedColumnId,
    blockId: newBlock.id,
  };
}

/**
 * Moves an existing block within or across columns/sections while preserving its exact ID and properties.
 */
export function moveBlockInDesign(designJson, from, to) {
  if (!designJson?.sections || !from?.sectionId || !from?.columnId || !from?.blockId) {
    return { ok: false, reason: 'invalid' };
  }
  if (!to?.sectionId || !to?.columnId) {
    return { ok: false, reason: 'invalid-target' };
  }

  const srcSection = designJson.sections.find((s) => s.id === from.sectionId);
  const srcColumn = srcSection?.columns?.find((c) => c.id === from.columnId);
  if (!srcColumn) {
    return { ok: false, reason: 'not-found' };
  }
  const fromIndex = srcColumn.blocks.findIndex((b) => b.id === from.blockId);
  if (fromIndex === -1) {
    return { ok: false, reason: 'not-found' };
  }

  const dstSection = designJson.sections.find((s) => s.id === to.sectionId);
  const dstColumn = dstSection?.columns?.find((c) => c.id === to.columnId);
  if (!dstColumn) {
    return { ok: false, reason: 'invalid-target' };
  }

  const sameColumn = from.sectionId === to.sectionId && from.columnId === to.columnId;

  if (!sameColumn && dstColumn.blocks.length >= TEMPLATE_LIMITS.MAX_BLOCKS_PER_COLUMN) {
    return {
      ok: false,
      reason: 'limit',
      message: `A column can hold at most ${TEMPLATE_LIMITS.MAX_BLOCKS_PER_COLUMN} blocks.`,
    };
  }

  if (sameColumn) {
    const rawTarget = typeof to.index === 'number' ? to.index : fromIndex;
    const clampedTarget = Math.max(0, Math.min(rawTarget, srcColumn.blocks.length - 1));
    if (fromIndex === clampedTarget) {
      return { ok: false, reason: 'no-op' };
    }

    const nextDesign = cloneDesign(designJson);
    const nextCol = nextDesign.sections
      .find((s) => s.id === from.sectionId)
      .columns.find((c) => c.id === from.columnId);
    nextCol.blocks = arrayMoveImmutable(nextCol.blocks, fromIndex, clampedTarget);
    return {
      ok: true,
      designJson: nextDesign,
      sectionId: to.sectionId,
      columnId: to.columnId,
      blockId: from.blockId,
    };
  }

  const nextDesign = cloneDesign(designJson);
  const nextSrcCol = nextDesign.sections
    .find((s) => s.id === from.sectionId)
    .columns.find((c) => c.id === from.columnId);
  const nextDstCol = nextDesign.sections
    .find((s) => s.id === to.sectionId)
    .columns.find((c) => c.id === to.columnId);

  const [movedBlock] = nextSrcCol.blocks.splice(fromIndex, 1);
  const insertIndex =
    typeof to.index === 'number'
      ? Math.max(0, Math.min(to.index, nextDstCol.blocks.length))
      : nextDstCol.blocks.length;
  nextDstCol.blocks.splice(insertIndex, 0, movedBlock);

  return {
    ok: true,
    designJson: nextDesign,
    sectionId: to.sectionId,
    columnId: to.columnId,
    blockId: movedBlock.id,
  };
}

/**
 * Inserts a new section preset at optional target index. Enforces MAX_SECTIONS.
 */
export function insertSectionAtInDesign(designJson, options = {}) {
  if (!designJson) {
    return { ok: false, reason: 'invalid' };
  }
  if (designJson.sections.length >= TEMPLATE_LIMITS.MAX_SECTIONS) {
    return {
      ok: false,
      reason: 'limit',
      message: `Maximum of ${TEMPLATE_LIMITS.MAX_SECTIONS} sections reached.`,
    };
  }

  const { role = 'body', widths = ['100%'], backgroundColor, padding, index } = options;
  const newSection = createDefaultSection({ role, widths });
  if (backgroundColor) newSection.backgroundColor = backgroundColor;
  if (padding) newSection.padding = padding;
  const nextDesign = cloneDesign(designJson);
  const insertIndex =
    typeof index === 'number'
      ? Math.max(0, Math.min(index, nextDesign.sections.length))
      : nextDesign.sections.length;

  nextDesign.sections.splice(insertIndex, 0, newSection);
  return { ok: true, designJson: nextDesign, sectionId: newSection.id };
}

/**
 * Instantiates a marketing composite section blueprint with fresh unique IDs
 * across the section, columns, and all nested blocks.
 */
export function instantiateCompositeSection(templateSection) {
  const columns = (templateSection.columns || []).map((col) => ({
    id: createNodeId('col'),
    width: col.width || '100%',
    ...(col.backgroundColor ? { backgroundColor: col.backgroundColor } : {}),
    ...(col.padding ? { padding: col.padding } : {}),
    ...(col.verticalAlign ? { verticalAlign: col.verticalAlign } : {}),
    blocks: (col.blocks || []).map((blk) => ({
      ...cloneDesign(blk),
      id: createNodeId('blk'),
    })),
  }));

  return {
    id: createNodeId('sec'),
    role: templateSection.role || 'body',
    backgroundColor: templateSection.backgroundColor || '#FFFFFF',
    padding: templateSection.padding || '20px 0px',
    columns,
  };
}

export function insertCompositeSectionInDesign(designJson, templateSection, index) {
  if (!designJson || !templateSection) {
    return { ok: false, reason: 'invalid' };
  }
  if (designJson.sections.length >= TEMPLATE_LIMITS.MAX_SECTIONS) {
    return {
      ok: false,
      reason: 'limit',
      message: `Maximum of ${TEMPLATE_LIMITS.MAX_SECTIONS} sections reached.`,
    };
  }

  const incomingBlocks = (templateSection.columns || []).reduce(
    (sum, col) => sum + (col.blocks?.length || 0),
    0,
  );
  if (countTotalBlocks(designJson) + incomingBlocks > TEMPLATE_LIMITS.MAX_TOTAL_BLOCKS) {
    return {
      ok: false,
      reason: 'limit',
      message: `Adding this section would exceed the ${TEMPLATE_LIMITS.MAX_TOTAL_BLOCKS}-block limit.`,
    };
  }

  const newSection = instantiateCompositeSection(templateSection);
  const nextDesign = cloneDesign(designJson);
  const insertIndex =
    typeof index === 'number'
      ? Math.max(0, Math.min(index, nextDesign.sections.length))
      : nextDesign.sections.length;

  nextDesign.sections.splice(insertIndex, 0, newSection);
  return { ok: true, designJson: nextDesign, sectionId: newSection.id };
}

export function duplicateSectionInDesign(designJson, sectionId) {
  if (!designJson?.sections) {
    return { ok: false, reason: 'invalid' };
  }
  if (designJson.sections.length >= TEMPLATE_LIMITS.MAX_SECTIONS) {
    return {
      ok: false,
      reason: 'limit',
      message: `Maximum of ${TEMPLATE_LIMITS.MAX_SECTIONS} sections reached.`,
    };
  }

  const sourceIdx = designJson.sections.findIndex((s) => s.id === sectionId);
  if (sourceIdx === -1) {
    return { ok: false, reason: 'not-found' };
  }

  const sourceSection = designJson.sections[sourceIdx];
  return insertCompositeSectionInDesign(designJson, sourceSection, sourceIdx + 1);
}

export function duplicateBlockInDesign(designJson, sectionId, columnId, blockId) {
  if (!designJson?.sections) {
    return { ok: false, reason: 'invalid' };
  }
  if (countTotalBlocks(designJson) >= TEMPLATE_LIMITS.MAX_TOTAL_BLOCKS) {
    return {
      ok: false,
      reason: 'limit',
      message: `Template cannot exceed ${TEMPLATE_LIMITS.MAX_TOTAL_BLOCKS} total blocks.`,
    };
  }

  const srcSection = designJson.sections.find((s) => s.id === sectionId);
  const srcColumn = srcSection?.columns?.find((c) => c.id === columnId);
  if (!srcColumn) {
    return { ok: false, reason: 'not-found' };
  }
  if (srcColumn.blocks.length >= TEMPLATE_LIMITS.MAX_BLOCKS_PER_COLUMN) {
    return {
      ok: false,
      reason: 'limit',
      message: `A column can hold at most ${TEMPLATE_LIMITS.MAX_BLOCKS_PER_COLUMN} blocks.`,
    };
  }
  const blockIdx = srcColumn.blocks.findIndex((b) => b.id === blockId);
  if (blockIdx === -1) {
    return { ok: false, reason: 'not-found' };
  }

  const nextDesign = cloneDesign(designJson);
  const nextCol = nextDesign.sections
    .find((s) => s.id === sectionId)
    .columns.find((c) => c.id === columnId);
  const clonedBlock = {
    ...cloneDesign(nextCol.blocks[blockIdx]),
    id: createNodeId('blk'),
  };
  nextCol.blocks.splice(blockIdx + 1, 0, clonedBlock);

  return {
    ok: true,
    designJson: nextDesign,
    sectionId,
    columnId,
    blockId: clonedBlock.id,
  };
}
