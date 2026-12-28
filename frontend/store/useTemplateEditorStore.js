import { create } from 'zustand';
import { TEMPLATE_LIMITS } from '@/features/templates/constants/blockCatalog';
import {
  cloneDesign,
  createDefaultColumn,
  duplicateBlockInDesign,
  duplicateSectionInDesign,
  insertBlockAtInDesign,
  insertCompositeSectionInDesign,
  insertSectionAtInDesign,
  moveBlockInDesign,
  moveColumnInDesign,
  moveSectionInDesign,
  normalizeDesignJson,
  resolveTargetColumn,
} from '@/features/templates/utils/designHelpers';

const HISTORY_COALESCE_WINDOW_MS = 800;

function pushHistory(past, snapshot) {
  const nextPast = [...past, cloneDesign(snapshot)];
  if (nextPast.length > TEMPLATE_LIMITS.MAX_HISTORY_STATES) {
    return nextPast.slice(nextPast.length - TEMPLATE_LIMITS.MAX_HISTORY_STATES);
  }
  return nextPast;
}

function shouldCoalesce(state, coalesceKey) {
  if (!coalesceKey || !state.lastHistoryKey || !state.lastHistoryAt) {
    return false;
  }
  return (
    state.lastHistoryKey === coalesceKey &&
    Date.now() - state.lastHistoryAt < HISTORY_COALESCE_WINDOW_MS
  );
}

const INITIAL_STATE = {
  templateId: null,
  templateMeta: {
    name: '',
    subject: '',
    previewText: '',
    status: 'DRAFT',
    schemaVersion: TEMPLATE_LIMITS.SCHEMA_VERSION,
  },
  designJson: null,
  selectedNode: { kind: 'global' },
  past: [],
  future: [],
  lastHistoryKey: null,
  lastHistoryAt: 0,
  isDirty: false,
  isSaving: false,
  lastSavedAt: null,
  saveError: null,
  limitMessage: null,
};

/**
 * Strictly in-memory Zustand store for the Email Template Editor.
 * Never persists template data to localStorage or sessionStorage.
 */
export const useTemplateEditorStore = create((set, get) => ({
  ...INITIAL_STATE,

  loadTemplate: (template) => {
    const normalized = normalizeDesignJson(template?.designJson);
    set({
      templateId: template?.id || null,
      templateMeta: {
        name: template?.name || '',
        subject: template?.subject ?? '',
        previewText: template?.previewText ?? '',
        status: template?.status || 'DRAFT',
        schemaVersion: template?.schemaVersion || TEMPLATE_LIMITS.SCHEMA_VERSION,
      },
      designJson: normalized,
      selectedNode: { kind: 'global' },
      past: [],
      future: [],
      lastHistoryKey: null,
      lastHistoryAt: 0,
      isDirty: false,
      isSaving: false,
      lastSavedAt: template?.updatedAt || null,
      saveError: null,
      limitMessage: null,
    });
  },

  clearLimitMessage: () => set({ limitMessage: null }),

  selectNode: (selectedNode) =>
    set({
      selectedNode: selectedNode || { kind: 'global' },
      limitMessage: null,
      lastHistoryKey: null,
      lastHistoryAt: 0,
    }),

  updateMeta: (patch) =>
    set((state) => ({
      templateMeta: { ...state.templateMeta, ...patch },
      isDirty: true,
      saveError: null,
    })),

  updateGlobalStyles: (patch) =>
    set((state) => {
      if (!state.designJson) return state;
      const nextDesign = cloneDesign(state.designJson);
      nextDesign.globalStyles = {
        ...nextDesign.globalStyles,
        ...patch,
      };
      const coalesceKey = `global:${Object.keys(patch).sort().join(',')}`;
      const coalesce = shouldCoalesce(state, coalesceKey);
      return {
        designJson: nextDesign,
        past: coalesce ? state.past : pushHistory(state.past, state.designJson),
        future: [],
        lastHistoryKey: coalesceKey,
        lastHistoryAt: Date.now(),
        isDirty: true,
        saveError: null,
      };
    }),

  addSection: (options = {}) => {
    const state = get();
    const result = insertSectionAtInDesign(state.designJson, options);
    if (!result.ok) {
      if (result.message) set({ limitMessage: result.message });
      return result;
    }

    set({
      designJson: result.designJson,
      selectedNode: { kind: 'section', sectionId: result.sectionId },
      past: pushHistory(state.past, state.designJson),
      future: [],
      lastHistoryKey: null,
      lastHistoryAt: 0,
      isDirty: true,
      saveError: null,
      limitMessage: null,
    });
    return { ok: true, sectionId: result.sectionId };
  },

  moveSection: (sectionId, targetIndex) => {
    const state = get();
    const result = moveSectionInDesign(state.designJson, sectionId, targetIndex);
    if (!result.ok) {
      return result;
    }

    set({
      designJson: result.designJson,
      past: pushHistory(state.past, state.designJson),
      future: [],
      lastHistoryKey: null,
      lastHistoryAt: 0,
      isDirty: true,
      saveError: null,
      limitMessage: null,
    });
    return { ok: true };
  },

  addCompositeSection: (templateSection, index) => {
    const state = get();
    const result = insertCompositeSectionInDesign(state.designJson, templateSection, index);
    if (!result.ok) {
      if (result.message) set({ limitMessage: result.message });
      return result;
    }

    set({
      designJson: result.designJson,
      selectedNode: { kind: 'section', sectionId: result.sectionId },
      past: pushHistory(state.past, state.designJson),
      future: [],
      lastHistoryKey: null,
      lastHistoryAt: 0,
      isDirty: true,
      saveError: null,
      limitMessage: null,
    });
    return { ok: true, sectionId: result.sectionId };
  },

  duplicateSection: (sectionId) => {
    const state = get();
    const result = duplicateSectionInDesign(state.designJson, sectionId);
    if (!result.ok) {
      if (result.message) set({ limitMessage: result.message });
      return result;
    }

    set({
      designJson: result.designJson,
      selectedNode: { kind: 'section', sectionId: result.sectionId },
      past: pushHistory(state.past, state.designJson),
      future: [],
      lastHistoryKey: null,
      lastHistoryAt: 0,
      isDirty: true,
      saveError: null,
      limitMessage: null,
    });
    return { ok: true, sectionId: result.sectionId };
  },

  duplicateBlock: (sectionId, columnId, blockId) => {
    const state = get();
    const result = duplicateBlockInDesign(state.designJson, sectionId, columnId, blockId);
    if (!result.ok) {
      if (result.message) set({ limitMessage: result.message });
      return result;
    }

    set({
      designJson: result.designJson,
      selectedNode: {
        kind: 'block',
        sectionId: result.sectionId,
        columnId: result.columnId,
        blockId: result.blockId,
      },
      past: pushHistory(state.past, state.designJson),
      future: [],
      lastHistoryKey: null,
      lastHistoryAt: 0,
      isDirty: true,
      saveError: null,
      limitMessage: null,
    });
    return { ok: true, blockId: result.blockId };
  },

  updateSection: (sectionId, patch) =>
    set((state) => {
      if (!state.designJson) return state;
      const nextDesign = cloneDesign(state.designJson);
      const section = nextDesign.sections.find((s) => s.id === sectionId);
      if (!section) return state;
      Object.assign(section, patch);
      const coalesceKey = `section:${sectionId}:${Object.keys(patch).sort().join(',')}`;
      const coalesce = shouldCoalesce(state, coalesceKey);
      return {
        designJson: nextDesign,
        past: coalesce ? state.past : pushHistory(state.past, state.designJson),
        future: [],
        lastHistoryKey: coalesceKey,
        lastHistoryAt: Date.now(),
        isDirty: true,
        saveError: null,
      };
    }),

  deleteSection: (sectionId) =>
    set((state) => {
      if (!state.designJson) return state;
      const nextDesign = cloneDesign(state.designJson);
      nextDesign.sections = nextDesign.sections.filter((s) => s.id !== sectionId);
      const resetSelection = state.selectedNode?.sectionId === sectionId;
      return {
        designJson: nextDesign,
        selectedNode: resetSelection ? { kind: 'global' } : state.selectedNode,
        past: pushHistory(state.past, state.designJson),
        future: [],
        lastHistoryKey: null,
        lastHistoryAt: 0,
        isDirty: true,
        saveError: null,
        limitMessage: null,
      };
    }),

  addColumn: (sectionId) => {
    const state = get();
    if (!state.designJson) return { ok: false };
    const section = state.designJson.sections.find((s) => s.id === sectionId);
    if (!section) return { ok: false };
    if (section.columns.length >= TEMPLATE_LIMITS.MAX_COLUMNS_PER_SECTION) {
      set({
        limitMessage: `A section can have at most ${TEMPLATE_LIMITS.MAX_COLUMNS_PER_SECTION} columns.`,
      });
      return { ok: false, reason: 'limit' };
    }

    const nextDesign = cloneDesign(state.designJson);
    const targetSection = nextDesign.sections.find((s) => s.id === sectionId);
    const nextCount = targetSection.columns.length + 1;
    const equalWidth = `${Math.floor(100 / nextCount)}%`;
    const newCol = createDefaultColumn(equalWidth);
    targetSection.columns.push(newCol);
    targetSection.columns.forEach((col, idx) => {
      col.width =
        idx === nextCount - 1
          ? `${100 - Math.floor(100 / nextCount) * (nextCount - 1)}%`
          : equalWidth;
    });

    set({
      designJson: nextDesign,
      selectedNode: { kind: 'column', sectionId, columnId: newCol.id },
      past: pushHistory(state.past, state.designJson),
      future: [],
      lastHistoryKey: null,
      lastHistoryAt: 0,
      isDirty: true,
      saveError: null,
      limitMessage: null,
    });
    return { ok: true, columnId: newCol.id };
  },

  moveColumn: (sectionId, columnId, targetIndex) => {
    const state = get();
    const result = moveColumnInDesign(state.designJson, sectionId, columnId, targetIndex);
    if (!result.ok) {
      return result;
    }

    set({
      designJson: result.designJson,
      past: pushHistory(state.past, state.designJson),
      future: [],
      lastHistoryKey: null,
      lastHistoryAt: 0,
      isDirty: true,
      saveError: null,
      limitMessage: null,
    });
    return { ok: true };
  },

  updateColumn: (sectionId, columnId, patch) =>
    set((state) => {
      if (!state.designJson) return state;
      const nextDesign = cloneDesign(state.designJson);
      const section = nextDesign.sections.find((s) => s.id === sectionId);
      const column = section?.columns.find((c) => c.id === columnId);
      if (!column) return state;
      Object.assign(column, patch);
      const coalesceKey = `column:${columnId}:${Object.keys(patch).sort().join(',')}`;
      const coalesce = shouldCoalesce(state, coalesceKey);
      return {
        designJson: nextDesign,
        past: coalesce ? state.past : pushHistory(state.past, state.designJson),
        future: [],
        lastHistoryKey: coalesceKey,
        lastHistoryAt: Date.now(),
        isDirty: true,
        saveError: null,
      };
    }),

  deleteColumn: (sectionId, columnId) =>
    set((state) => {
      if (!state.designJson) return state;
      const section = state.designJson.sections.find((s) => s.id === sectionId);
      if (!section || section.columns.length <= 1) {
        return {
          limitMessage: 'A section must keep at least one column. Delete the section instead.',
        };
      }

      const nextDesign = cloneDesign(state.designJson);
      const targetSection = nextDesign.sections.find((s) => s.id === sectionId);
      targetSection.columns = targetSection.columns.filter((c) => c.id !== columnId);
      const nextCount = targetSection.columns.length;
      const equalWidth = `${Math.floor(100 / nextCount)}%`;
      targetSection.columns.forEach((col, idx) => {
        col.width =
          idx === nextCount - 1
            ? `${100 - Math.floor(100 / nextCount) * (nextCount - 1)}%`
            : equalWidth;
      });

      const resetSelection =
        state.selectedNode?.sectionId === sectionId && state.selectedNode?.columnId === columnId;

      return {
        designJson: nextDesign,
        selectedNode: resetSelection ? { kind: 'section', sectionId } : state.selectedNode,
        past: pushHistory(state.past, state.designJson),
        future: [],
        lastHistoryKey: null,
        lastHistoryAt: 0,
        isDirty: true,
        saveError: null,
        limitMessage: null,
      };
    }),

  addBlock: (blockType) => {
    const state = get();
    const target = resolveTargetColumn(state.designJson, state.selectedNode);
    return get().insertBlockAt(blockType, target);
  },

  insertBlockAt: (blockType, target = null) => {
    const state = get();
    const result = insertBlockAtInDesign(state.designJson, blockType, target);
    if (!result.ok) {
      if (result.message) set({ limitMessage: result.message });
      return result;
    }

    set({
      designJson: result.designJson,
      selectedNode: {
        kind: 'block',
        sectionId: result.sectionId,
        columnId: result.columnId,
        blockId: result.blockId,
      },
      past: pushHistory(state.past, state.designJson),
      future: [],
      lastHistoryKey: null,
      lastHistoryAt: 0,
      isDirty: true,
      saveError: null,
      limitMessage: null,
    });
    return {
      ok: true,
      sectionId: result.sectionId,
      columnId: result.columnId,
      blockId: result.blockId,
    };
  },

  moveBlock: (from, to) => {
    const state = get();
    const result = moveBlockInDesign(state.designJson, from, to);
    if (!result.ok) {
      if (result.message) set({ limitMessage: result.message });
      return result;
    }

    const keepSelectionOnMoved =
      state.selectedNode?.kind === 'block' && state.selectedNode?.blockId === from.blockId;

    set({
      designJson: result.designJson,
      selectedNode: keepSelectionOnMoved
        ? {
            kind: 'block',
            sectionId: result.sectionId,
            columnId: result.columnId,
            blockId: result.blockId,
          }
        : state.selectedNode,
      past: pushHistory(state.past, state.designJson),
      future: [],
      lastHistoryKey: null,
      lastHistoryAt: 0,
      isDirty: true,
      saveError: null,
      limitMessage: null,
    });
    return { ok: true };
  },

  updateBlock: (sectionId, columnId, blockId, patch) =>
    set((state) => {
      if (!state.designJson) return state;
      const nextDesign = cloneDesign(state.designJson);
      const section = nextDesign.sections.find((s) => s.id === sectionId);
      const column = section?.columns.find((c) => c.id === columnId);
      const block = column?.blocks.find((b) => b.id === blockId);
      if (!block) return state;
      Object.assign(block, patch);
      const coalesceKey = `block:${blockId}:${Object.keys(patch).sort().join(',')}`;
      const coalesce = shouldCoalesce(state, coalesceKey);
      return {
        designJson: nextDesign,
        past: coalesce ? state.past : pushHistory(state.past, state.designJson),
        future: [],
        lastHistoryKey: coalesceKey,
        lastHistoryAt: Date.now(),
        isDirty: true,
        saveError: null,
      };
    }),

  deleteBlock: (sectionId, columnId, blockId) =>
    set((state) => {
      if (!state.designJson) return state;
      const nextDesign = cloneDesign(state.designJson);
      const section = nextDesign.sections.find((s) => s.id === sectionId);
      const column = section?.columns.find((c) => c.id === columnId);
      if (!column) return state;
      column.blocks = column.blocks.filter((b) => b.id !== blockId);

      const resetSelection =
        state.selectedNode?.sectionId === sectionId &&
        state.selectedNode?.columnId === columnId &&
        state.selectedNode?.blockId === blockId;

      return {
        designJson: nextDesign,
        selectedNode: resetSelection
          ? { kind: 'column', sectionId, columnId }
          : state.selectedNode,
        past: pushHistory(state.past, state.designJson),
        future: [],
        lastHistoryKey: null,
        lastHistoryAt: 0,
        isDirty: true,
        saveError: null,
        limitMessage: null,
      };
    }),

  undo: () =>
    set((state) => {
      if (state.past.length === 0 || !state.designJson) return state;
      const previous = state.past[state.past.length - 1];
      return {
        designJson: cloneDesign(previous),
        past: state.past.slice(0, -1),
        future: [cloneDesign(state.designJson), ...state.future].slice(
          0,
          TEMPLATE_LIMITS.MAX_HISTORY_STATES,
        ),
        lastHistoryKey: null,
        lastHistoryAt: 0,
        isDirty: true,
        saveError: null,
        limitMessage: null,
      };
    }),

  redo: () =>
    set((state) => {
      if (state.future.length === 0 || !state.designJson) return state;
      const next = state.future[0];
      return {
        designJson: cloneDesign(next),
        past: pushHistory(state.past, state.designJson),
        future: state.future.slice(1),
        lastHistoryKey: null,
        lastHistoryAt: 0,
        isDirty: true,
        saveError: null,
        limitMessage: null,
      };
    }),

  setSaving: (isSaving) => set({ isSaving }),

  setSaveError: (saveError) => set({ saveError }),

  markSaved: (updatedTemplate) =>
    set((state) => ({
      templateMeta: updatedTemplate
        ? {
            name: updatedTemplate.name ?? state.templateMeta.name,
            subject: updatedTemplate.subject ?? '',
            previewText: updatedTemplate.previewText ?? '',
            status: updatedTemplate.status || state.templateMeta.status,
            schemaVersion: updatedTemplate.schemaVersion || state.templateMeta.schemaVersion,
          }
        : state.templateMeta,
      designJson: updatedTemplate?.designJson
        ? normalizeDesignJson(updatedTemplate.designJson)
        : state.designJson,
      lastHistoryKey: null,
      lastHistoryAt: 0,
      isDirty: false,
      isSaving: false,
      lastSavedAt: updatedTemplate?.updatedAt || new Date().toISOString(),
      saveError: null,
    })),

  reset: () => set({ ...INITIAL_STATE }),
}));
