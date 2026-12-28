'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  closestCenter,
  pointerWithin,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import { sortableKeyboardCoordinates } from '@dnd-kit/sortable';
import {
  Alert,
  App,
  Button,
  Col,
  Drawer,
  Flex,
  Grid,
  Layout,
  Result,
  Row,
  Spin,
  Typography,
} from 'antd';
import { ArrowLeftOutlined } from '@ant-design/icons';
import ErrorMessage from '@/components/common/ErrorMessage';
import { useTemplateDetail, useUpdateTemplate } from '@/hooks/useTemplates';
import { useAuthStore } from '@/store/useAuthStore';
import { useTemplateEditorStore } from '@/store/useTemplateEditorStore';
import { ROUTES } from '@/constants/routes';
import { getUserFriendlyErrorMessage } from '@/utils/handleApiError';
import { MARKETING_COMPOSITE_ITEMS } from '../constants/marketingBlocks';
import { cleanDesignForSave } from '../utils/designHelpers';
import { validateSavePayload } from '../utils/templateValidation';
import EditorToolbar from './EditorToolbar';
import BlockPalette from './BlockPalette';
import EmailCanvas from './EmailCanvas';
import PropertiesInspector from './PropertiesInspector';
import DragPreviewOverlay from './DragPreviewOverlay';
import TemplatePreviewModal from './TemplatePreviewModal';

const { Content } = Layout;

function isTypingTarget(target) {
  if (!target || typeof target !== 'object') return false;
  const tag = target.tagName?.toLowerCase();
  if (tag === 'input' || tag === 'textarea' || tag === 'select' || target.isContentEditable) {
    return true;
  }
  if (typeof target.closest === 'function') {
    return Boolean(
      target.closest(
        '.ant-select, .ant-picker, .ant-color-picker, .ant-input, .ant-input-number, [role="textbox"], [role="combobox"]',
      ),
    );
  }
  return false;
}

function createTypeAwareCollisionDetection() {
  return (args) => {
    const activeData = args.active?.data?.current;
    if (!activeData) {
      return closestCenter(args);
    }

    const filteredContainers = args.droppableContainers.filter((container) => {
      const overData = container.data?.current;
      if (!overData) return false;

      if (activeData.kind === 'section') {
        return overData.kind === 'section';
      }
      if (activeData.kind === 'column') {
        return overData.kind === 'column' && overData.sectionId === activeData.sectionId;
      }
      if (activeData.kind === 'palette-section' || activeData.kind === 'palette-marketing') {
        return overData.kind === 'section' || overData.kind === 'canvas-end';
      }
      if (activeData.kind === 'block') {
        return overData.kind === 'block' || overData.kind === 'column';
      }
      if (activeData.kind === 'palette-block') {
        return (
          overData.kind === 'block' ||
          overData.kind === 'column' ||
          overData.kind === 'canvas-end'
        );
      }
      return false;
    });

    const nextArgs = { ...args, droppableContainers: filteredContainers };
    const pointerHits = pointerWithin(nextArgs);
    if (pointerHits.length > 0) {
      if (activeData.kind === 'block' || activeData.kind === 'palette-block') {
        const blockHit = pointerHits.find(
          (hit) =>
            filteredContainers.find((c) => c.id === hit.id)?.data?.current?.kind === 'block',
        );
        if (blockHit) return [blockHit];
      }
      return pointerHits;
    }

    return closestCenter(nextArgs);
  };
}

export default function TemplateEditor({ templateId }) {
  const router = useRouter();
  const screens = Grid.useBreakpoint();
  const isDesktop = screens.lg !== false;
  const { modal, notification } = App.useApp();

  const membership = useAuthStore((state) => state.membership);
  const templatePerms = membership?.role?.permissions?.templates || {};
  const canView = Boolean(templatePerms.view);
  const canUpdate = Boolean(templatePerms.update);
  const readOnly = !canUpdate;

  const [blocksDrawerOpen, setBlocksDrawerOpen] = useState(false);
  const [propertiesDrawerOpen, setPropertiesDrawerOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [canvasViewport, setCanvasViewport] = useState('desktop');
  const [zoomLevel, setZoomLevel] = useState(100);
  const [activeDrag, setActiveDrag] = useState(null);
  const [overId, setOverId] = useState(null);

  const loadedTemplateId = useTemplateEditorStore((state) => state.templateId);
  const templateMeta = useTemplateEditorStore((state) => state.templateMeta);
  const designJson = useTemplateEditorStore((state) => state.designJson);
  const selectedNode = useTemplateEditorStore((state) => state.selectedNode);
  const past = useTemplateEditorStore((state) => state.past);
  const future = useTemplateEditorStore((state) => state.future);
  const isDirty = useTemplateEditorStore((state) => state.isDirty);
  const isSaving = useTemplateEditorStore((state) => state.isSaving);
  const lastSavedAt = useTemplateEditorStore((state) => state.lastSavedAt);
  const saveError = useTemplateEditorStore((state) => state.saveError);
  const limitMessage = useTemplateEditorStore((state) => state.limitMessage);

  const loadTemplate = useTemplateEditorStore((state) => state.loadTemplate);
  const clearLimitMessage = useTemplateEditorStore((state) => state.clearLimitMessage);
  const selectNode = useTemplateEditorStore((state) => state.selectNode);
  const updateMeta = useTemplateEditorStore((state) => state.updateMeta);
  const updateGlobalStyles = useTemplateEditorStore((state) => state.updateGlobalStyles);
  const addSection = useTemplateEditorStore((state) => state.addSection);
  const addCompositeSection = useTemplateEditorStore((state) => state.addCompositeSection);
  const duplicateSection = useTemplateEditorStore((state) => state.duplicateSection);
  const moveSection = useTemplateEditorStore((state) => state.moveSection);
  const updateSection = useTemplateEditorStore((state) => state.updateSection);
  const deleteSection = useTemplateEditorStore((state) => state.deleteSection);
  const addColumn = useTemplateEditorStore((state) => state.addColumn);
  const moveColumn = useTemplateEditorStore((state) => state.moveColumn);
  const updateColumn = useTemplateEditorStore((state) => state.updateColumn);
  const deleteColumn = useTemplateEditorStore((state) => state.deleteColumn);
  const addBlock = useTemplateEditorStore((state) => state.addBlock);
  const insertBlockAt = useTemplateEditorStore((state) => state.insertBlockAt);
  const duplicateBlock = useTemplateEditorStore((state) => state.duplicateBlock);
  const moveBlock = useTemplateEditorStore((state) => state.moveBlock);
  const updateBlock = useTemplateEditorStore((state) => state.updateBlock);
  const deleteBlock = useTemplateEditorStore((state) => state.deleteBlock);
  const undo = useTemplateEditorStore((state) => state.undo);
  const redo = useTemplateEditorStore((state) => state.redo);
  const setSaving = useTemplateEditorStore((state) => state.setSaving);
  const setSaveError = useTemplateEditorStore((state) => state.setSaveError);
  const markSaved = useTemplateEditorStore((state) => state.markSaved);
  const reset = useTemplateEditorStore((state) => state.reset);

  const sensors = useSensors(
    useSensor(MouseSensor, {
      activationConstraint: { distance: 6 },
    }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 180, tolerance: 8 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  const collisionDetection = useCallback(createTypeAwareCollisionDetection(), []);

  const {
    data: templateData,
    isLoading,
    isError,
    error,
    refetch,
  } = useTemplateDetail(templateId, { enabled: canView && Boolean(templateId) });

  const updateMutation = useUpdateTemplate();

  useEffect(() => {
    if (templateData?.id && templateData.id !== loadedTemplateId) {
      loadTemplate(templateData);
    }
  }, [templateData, loadedTemplateId, loadTemplate]);

  useEffect(() => {
    return () => {
      reset();
    };
  }, [reset]);

  useEffect(() => {
    if (!isDirty) return undefined;
    const handleBeforeUnload = (event) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isDirty]);

  // Keyboard shortcuts for Undo/Redo (Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z, Ctrl+Y).
  useEffect(() => {
    if (readOnly) return undefined;
    const handleKeyDown = (event) => {
      if (activeDrag || isTypingTarget(event.target)) {
        return;
      }

      const isMod = event.metaKey || event.ctrlKey;
      if (!isMod) return;

      const key = event.key.toLowerCase();
      if (key === 'z' && !event.shiftKey) {
        event.preventDefault();
        undo();
      } else if ((key === 'z' && event.shiftKey) || (key === 'y' && !event.shiftKey)) {
        event.preventDefault();
        redo();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [readOnly, activeDrag, undo, redo]);

  const handleMoveBlockStep = useCallback(
    (sectionId, columnId, blockId, targetIndex) => {
      moveBlock(
        { sectionId, columnId, blockId },
        { sectionId, columnId, index: targetIndex },
      );
    },
    [moveBlock],
  );

  const handleAddHeroBanner = useCallback(() => {
    const hero = MARKETING_COMPOSITE_ITEMS.find((item) => item.key === 'hero-banner');
    if (hero) {
      addCompositeSection(hero.buildSection());
    }
  }, [addCompositeSection]);

  const handleDragStart = useCallback(
    (event) => {
      if (readOnly) return;
      setActiveDrag(event.active?.data?.current || null);
      setOverId(null);
    },
    [readOnly],
  );

  const handleDragOver = useCallback((event) => {
    setOverId(event.over?.id ?? null);
  }, []);

  const handleDragCancel = useCallback(() => {
    setActiveDrag(null);
    setOverId(null);
  }, []);

  const handleDragEnd = useCallback(
    (event) => {
      const activeData = event.active?.data?.current;
      const overData = event.over?.data?.current;

      setActiveDrag(null);
      setOverId(null);

      if (readOnly || !designJson || !activeData || !overData) {
        return;
      }

      if (activeData.kind === 'section' && overData.kind === 'section') {
        const targetIndex = designJson.sections.findIndex((s) => s.id === overData.sectionId);
        if (targetIndex !== -1) {
          moveSection(activeData.sectionId, targetIndex);
        }
        return;
      }

      if (
        activeData.kind === 'column' &&
        overData.kind === 'column' &&
        activeData.sectionId === overData.sectionId
      ) {
        const parentSection = designJson.sections.find((s) => s.id === activeData.sectionId);
        const targetIndex = parentSection?.columns?.findIndex((c) => c.id === overData.columnId);
        if (typeof targetIndex === 'number' && targetIndex !== -1) {
          moveColumn(activeData.sectionId, activeData.columnId, targetIndex);
        }
        return;
      }

      if (activeData.kind === 'palette-section') {
        const options = {
          role: activeData.role,
          widths: activeData.widths,
          backgroundColor: activeData.backgroundColor,
          padding: activeData.padding,
        };
        if (overData.kind === 'section') {
          const targetIndex = designJson.sections.findIndex((s) => s.id === overData.sectionId);
          addSection({ ...options, index: targetIndex === -1 ? undefined : targetIndex });
        } else if (overData.kind === 'canvas-end') {
          addSection(options);
        }
        return;
      }

      if (activeData.kind === 'palette-marketing') {
        const composite = MARKETING_COMPOSITE_ITEMS.find(
          (item) => item.key === activeData.marketingKey,
        );
        if (!composite) return;
        if (overData.kind === 'section') {
          const targetIndex = designJson.sections.findIndex((s) => s.id === overData.sectionId);
          addCompositeSection(
            composite.buildSection(),
            targetIndex === -1 ? undefined : targetIndex,
          );
        } else if (overData.kind === 'canvas-end') {
          addCompositeSection(composite.buildSection());
        }
        return;
      }

      if (activeData.kind === 'palette-block') {
        if (overData.kind === 'block') {
          const section = designJson.sections.find((s) => s.id === overData.sectionId);
          const column = section?.columns?.find((c) => c.id === overData.columnId);
          const index = column?.blocks?.findIndex((b) => b.id === overData.blockId);
          if (typeof index === 'number' && index !== -1) {
            insertBlockAt(activeData.blockType, {
              sectionId: overData.sectionId,
              columnId: overData.columnId,
              index,
            });
          }
        } else if (overData.kind === 'column') {
          const section = designJson.sections.find((s) => s.id === overData.sectionId);
          const column = section?.columns?.find((c) => c.id === overData.columnId);
          if (column) {
            insertBlockAt(activeData.blockType, {
              sectionId: overData.sectionId,
              columnId: overData.columnId,
              index: column.blocks.length,
            });
          }
        } else if (overData.kind === 'canvas-end') {
          insertBlockAt(activeData.blockType, null);
        }
        return;
      }

      if (activeData.kind === 'block') {
        const from = {
          sectionId: activeData.sectionId,
          columnId: activeData.columnId,
          blockId: activeData.blockId,
        };

        if (overData.kind === 'block') {
          const section = designJson.sections.find((s) => s.id === overData.sectionId);
          const column = section?.columns?.find((c) => c.id === overData.columnId);
          const targetIndex = column?.blocks?.findIndex((b) => b.id === overData.blockId);
          if (typeof targetIndex === 'number' && targetIndex !== -1) {
            moveBlock(from, {
              sectionId: overData.sectionId,
              columnId: overData.columnId,
              index: targetIndex,
            });
          }
        } else if (overData.kind === 'column') {
          const section = designJson.sections.find((s) => s.id === overData.sectionId);
          const column = section?.columns?.find((c) => c.id === overData.columnId);
          if (column) {
            moveBlock(from, {
              sectionId: overData.sectionId,
              columnId: overData.columnId,
              index: column.blocks.length,
            });
          }
        }
      }
    },
    [
      readOnly,
      designJson,
      moveSection,
      moveColumn,
      addSection,
      addCompositeSection,
      insertBlockAt,
      moveBlock,
    ],
  );

  const handleBack = useCallback(() => {
    if (!isDirty) {
      router.push(ROUTES.TEMPLATES);
      return;
    }

    modal.confirm({
      title: 'Unsaved changes',
      content: 'You have unsaved changes. Leaving now will discard your recent edits.',
      okText: 'Discard & Leave',
      okButtonProps: { danger: true },
      cancelText: 'Keep Editing',
      onOk: () => router.push(ROUTES.TEMPLATES),
    });
  }, [isDirty, modal, router]);

  const handleSave = useCallback(async () => {
    if (readOnly || !designJson || isSaving) return;

    const candidatePayload = {
      name: (templateMeta.name || '').trim(),
      subject: templateMeta.subject?.trim() ? templateMeta.subject.trim() : null,
      previewText: templateMeta.previewText?.trim() ? templateMeta.previewText.trim() : null,
      status: templateMeta.status || 'DRAFT',
      designJson: cleanDesignForSave(designJson),
    };

    const validation = validateSavePayload(candidatePayload);
    if (!validation.valid) {
      const firstIssues = validation.errors
        .slice(0, 3)
        .map((issue) => (issue.path ? `${issue.path}: ${issue.message}` : issue.message))
        .join(' | ');
      setSaveError(firstIssues);
      notification.error({
        title: 'Please fix validation errors before saving',
        description: firstIssues,
        placement: 'topRight',
      });
      return;
    }

    setSaving(true);
    setSaveError(null);
    try {
      const updated = await updateMutation.mutateAsync({
        templateId,
        payload: validation.data,
      });
      markSaved(updated);
      notification.success({
        title: 'Template saved',
        description: `"${updated?.name || validation.data.name}" has been updated.`,
        placement: 'topRight',
      });
    } catch (err) {
      const message = getUserFriendlyErrorMessage(
        err,
        'Could not save the email template. Please try again.',
      );
      setSaveError(message);
      notification.error({
        title: 'Save failed',
        description: message,
        placement: 'topRight',
      });
    } finally {
      setSaving(false);
    }
  }, [
    readOnly,
    designJson,
    isSaving,
    templateMeta,
    setSaving,
    setSaveError,
    updateMutation,
    templateId,
    markSaved,
    notification,
  ]);

  if (!canView) {
    return (
      <Layout>
        <Content>
          <Result
            status="403"
            title="Access restricted"
            subTitle="Your current role does not have permission to view email templates."
            extra={
              <Button
                type="primary"
                icon={<ArrowLeftOutlined />}
                onClick={() => router.push(ROUTES.TEMPLATES)}
              >
                Back to Templates
              </Button>
            }
          />
        </Content>
      </Layout>
    );
  }

  if (isLoading || (!designJson && !isError)) {
    return (
      <Layout>
        <Content>
          <Flex vertical align="center" justify="center" gap="middle" style={{ minHeight: '80vh' }}>
            <Spin size="large" />
            <Typography.Text type="secondary">Loading MailPulse Email Studio...</Typography.Text>
          </Flex>
        </Content>
      </Layout>
    );
  }

  if (isError) {
    const status = error?.status || error?.response?.status;
    if (status === 404 || status === 400) {
      return (
        <Layout>
          <Content>
            <Result
              status="404"
              title="Template not found"
              subTitle="This template may have been deleted or belongs to another organization."
              extra={
                <Button
                  type="primary"
                  icon={<ArrowLeftOutlined />}
                  onClick={() => router.push(ROUTES.TEMPLATES)}
                >
                  Back to Templates
                </Button>
              }
            />
          </Content>
        </Layout>
      );
    }

    return (
      <Layout>
        <Content style={{ padding: 24 }}>
          <Flex vertical gap="middle">
            <ErrorMessage
              title="Could not load template"
              description={getUserFriendlyErrorMessage(error, 'Failed to fetch this email template.')}
              onRetry={() => refetch()}
            />
            <div>
              <Button
                icon={<ArrowLeftOutlined />}
                onClick={() => router.push(ROUTES.TEMPLATES)}
              >
                Back to Templates
              </Button>
            </div>
          </Flex>
        </Content>
      </Layout>
    );
  }

  const paletteNode = (
    <BlockPalette
      designJson={designJson}
      readOnly={readOnly}
      onAddBlock={(type) => {
        addBlock(type);
        if (!isDesktop) setBlocksDrawerOpen(false);
      }}
      onAddSection={(options) => {
        addSection(options);
        if (!isDesktop) setBlocksDrawerOpen(false);
      }}
      onAddCompositeSection={(sectionTemplate) => {
        addCompositeSection(sectionTemplate);
        if (!isDesktop) setBlocksDrawerOpen(false);
      }}
    />
  );

  const inspectorNode = (
    <PropertiesInspector
      templateMeta={templateMeta}
      designJson={designJson}
      selectedNode={selectedNode}
      readOnly={readOnly}
      onSelectGlobal={() => selectNode({ kind: 'global' })}
      onUpdateMeta={updateMeta}
      onUpdateGlobalStyles={updateGlobalStyles}
      onUpdateSection={updateSection}
      onUpdateColumn={updateColumn}
      onUpdateBlock={updateBlock}
      onDuplicateSection={duplicateSection}
      onDeleteSection={deleteSection}
      onDuplicateBlock={duplicateBlock}
      onDeleteBlock={deleteBlock}
    />
  );

  return (
    <Layout style={{ minHeight: '100vh', backgroundColor: '#F1F5F9' }}>
      <EditorToolbar
        templateMeta={templateMeta}
        isDesktop={isDesktop}
        isDirty={isDirty}
        isSaving={isSaving}
        readOnly={readOnly}
        canUndo={past.length > 0}
        canRedo={future.length > 0}
        lastSavedAt={lastSavedAt}
        canvasViewport={canvasViewport}
        zoomLevel={zoomLevel}
        onChangeViewport={setCanvasViewport}
        onChangeZoom={setZoomLevel}
        onRenameTemplate={(name) => updateMeta({ name })}
        onBack={handleBack}
        onUndo={undo}
        onRedo={redo}
        onPreview={() => setPreviewOpen(true)}
        onSave={handleSave}
        onOpenBlocksDrawer={() => setBlocksDrawerOpen(true)}
        onOpenPropertiesDrawer={() => setPropertiesDrawerOpen(true)}
      />

      <DndContext
        sensors={sensors}
        collisionDetection={collisionDetection}
        onDragStart={handleDragStart}
        onDragOver={handleDragOver}
        onDragCancel={handleDragCancel}
        onDragEnd={handleDragEnd}
      >
        <Content style={{ padding: 12 }}>
          <Flex vertical gap="small">
            {readOnly ? (
              <Alert
                type="info"
                showIcon
                title="Read-only mode"
                description="Your role can view and preview this template but does not have permission to edit or save changes."
              />
            ) : null}

            {saveError ? (
              <Alert
                type="error"
                showIcon
                closable
                title="Save error"
                description={saveError}
                onClose={() => setSaveError(null)}
              />
            ) : null}

            {limitMessage ? (
              <Alert
                type="warning"
                showIcon
                closable
                title="Limit reached"
                description={limitMessage}
                onClose={clearLimitMessage}
              />
            ) : null}

            <Row gutter={[12, 12]} align="top">
              {isDesktop ? (
                <Col lg={5} xl={5}>
                  {paletteNode}
                </Col>
              ) : null}

              <Col xs={24} lg={13} xl={13}>
                <EmailCanvas
                  designJson={designJson}
                  selectedNode={selectedNode}
                  readOnly={readOnly}
                  activeDrag={activeDrag}
                  overId={overId}
                  canvasViewport={canvasViewport}
                  zoomLevel={zoomLevel}
                  onSelectNode={selectNode}
                  onAddSection={addSection}
                  onAddHeroBanner={handleAddHeroBanner}
                  onAddColumn={addColumn}
                  onMoveSectionStep={moveSection}
                  onDuplicateSection={duplicateSection}
                  onMoveBlockStep={handleMoveBlockStep}
                  onDuplicateBlock={duplicateBlock}
                  onDeleteSection={deleteSection}
                  onDeleteColumn={deleteColumn}
                  onDeleteBlock={deleteBlock}
                />
              </Col>

              {isDesktop ? (
                <Col lg={6} xl={6}>
                  {inspectorNode}
                </Col>
              ) : null}
            </Row>
          </Flex>
        </Content>

        <DragOverlay dropAnimation={null}>
          <DragPreviewOverlay activeDrag={activeDrag} designJson={designJson} />
        </DragOverlay>

        {!isDesktop ? (
          <>
            <Drawer
              title="Content Studio"
              placement="left"
              open={blocksDrawerOpen}
              onClose={() => setBlocksDrawerOpen(false)}
            >
              {paletteNode}
            </Drawer>
            <Drawer
              title="Design Inspector"
              placement="right"
              open={propertiesDrawerOpen}
              onClose={() => setPropertiesDrawerOpen(false)}
            >
              {inspectorNode}
            </Drawer>
          </>
        ) : null}
      </DndContext>

      <TemplatePreviewModal
        open={previewOpen}
        templateId={templateId}
        templateName={templateMeta?.name}
        subject={templateMeta?.subject}
        previewText={templateMeta?.previewText}
        designJson={designJson}
        isDirty={isDirty}
        onClose={() => setPreviewOpen(false)}
      />
    </Layout>
  );
}
