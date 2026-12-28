'use client';

import {
  Badge,
  Button,
  Divider,
  Flex,
  Input,
  Layout,
  Segmented,
  Space,
  Tag,
  Tooltip,
  Typography,
} from 'antd';
import {
  AppstoreOutlined,
  ArrowLeftOutlined,
  DesktopOutlined,
  EyeOutlined,
  MobileOutlined,
  RedoOutlined,
  SaveOutlined,
  SettingOutlined,
  UndoOutlined,
  ZoomInOutlined,
  ZoomOutOutlined,
} from '@ant-design/icons';
import { TEMPLATE_STATUS_META } from '../constants/starterBlueprints';
import { formatRelativeTime } from '@/utils/formatDate';

const { Header } = Layout;

const ZOOM_STEPS = [75, 90, 100, 115];

const VIEWPORT_OPTIONS = [
  { value: 'desktop', icon: <DesktopOutlined />, title: 'Desktop canvas' },
  { value: 'mobile', icon: <MobileOutlined />, title: 'Mobile canvas (375px)' },
];

export default function EditorToolbar({
  templateMeta,
  isDesktop,
  isDirty,
  isSaving,
  readOnly,
  canUndo,
  canRedo,
  lastSavedAt,
  canvasViewport,
  zoomLevel,
  onChangeViewport,
  onChangeZoom,
  onRenameTemplate,
  onBack,
  onUndo,
  onRedo,
  onPreview,
  onSave,
  onOpenBlocksDrawer,
  onOpenPropertiesDrawer,
}) {
  const statusMeta = TEMPLATE_STATUS_META[templateMeta?.status] || {
    label: templateMeta?.status || 'Draft',
    color: 'default',
  };

  const zoomIdx = ZOOM_STEPS.indexOf(zoomLevel);
  const canZoomOut = zoomIdx > 0;
  const canZoomIn = zoomIdx !== -1 && zoomIdx < ZOOM_STEPS.length - 1;

  return (
    <Header
      style={{
        height: 60,
        lineHeight: '60px',
        padding: '0 16px',
        backgroundColor: '#FFFFFF',
        borderBottom: '1px solid #E2E8F0',
        position: 'sticky',
        top: 0,
        zIndex: 50,
      }}
    >
      <Flex align="center" justify="space-between" gap="small" style={{ height: '100%' }}>
        {/* Left: Back + editable template name + status */}
        <Flex align="center" gap={6} style={{ minWidth: 0, flex: '1 1 auto' }}>
          <Tooltip title="Back to Templates">
            <Button
              type="text"
              icon={<ArrowLeftOutlined />}
              onClick={onBack}
              aria-label="Back to Templates"
            >
              {isDesktop ? 'Templates' : null}
            </Button>
          </Tooltip>
          <Divider orientation="vertical" style={{ margin: '0 4px', height: 22 }} />

          <Input
            variant="borderless"
            value={templateMeta?.name || ''}
            disabled={readOnly}
            maxLength={150}
            placeholder="Untitled template"
            aria-label="Template name"
            onChange={(event) => onRenameTemplate(event.target.value)}
            style={{
              maxWidth: isDesktop ? 240 : 140,
              fontWeight: 600,
              fontSize: 14,
              color: '#0F172A',
              padding: '2px 6px',
            }}
          />

          {isDesktop ? (
            <>
              <Tag color={statusMeta.color} style={{ margin: 0 }}>
                {statusMeta.label}
              </Tag>
              <Flex align="center" gap={6} style={{ paddingLeft: 4 }}>
                <Badge status={isDirty ? 'warning' : 'success'} />
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                  {isDirty
                    ? 'Unsaved'
                    : lastSavedAt
                      ? `Saved ${formatRelativeTime(lastSavedAt)}`
                      : 'Saved'}
                </Typography.Text>
              </Flex>
            </>
          ) : null}
        </Flex>

        {/* Center: Viewport & Zoom controls (desktop) */}
        {isDesktop ? (
          <Flex align="center" gap="small" style={{ flex: '0 0 auto' }}>
            <Segmented
              size="small"
              value={canvasViewport}
              options={VIEWPORT_OPTIONS}
              onChange={onChangeViewport}
            />
            <Space.Compact size="small">
              <Tooltip title="Zoom out">
                <Button
                  icon={<ZoomOutOutlined />}
                  disabled={!canZoomOut}
                  onClick={() => onChangeZoom(ZOOM_STEPS[Math.max(0, zoomIdx - 1)])}
                  aria-label="Zoom out"
                />
              </Tooltip>
              <Button
                onClick={() => onChangeZoom(100)}
                style={{ minWidth: 54 }}
                aria-label="Reset zoom to 100%"
              >
                {zoomLevel}%
              </Button>
              <Tooltip title="Zoom in">
                <Button
                  icon={<ZoomInOutlined />}
                  disabled={!canZoomIn}
                  onClick={() =>
                    onChangeZoom(ZOOM_STEPS[Math.min(ZOOM_STEPS.length - 1, zoomIdx + 1)])
                  }
                  aria-label="Zoom in"
                />
              </Tooltip>
            </Space.Compact>
          </Flex>
        ) : null}

        {/* Right: Undo/Redo + Preview + Save */}
        <Flex align="center" gap={6} style={{ flex: '1 1 auto', justifyContent: 'flex-end' }}>
          {!isDesktop ? (
            <>
              <Button
                size="small"
                icon={<AppstoreOutlined />}
                onClick={onOpenBlocksDrawer}
                aria-label="Open Content Studio"
              />
              <Button
                size="small"
                icon={<SettingOutlined />}
                onClick={onOpenPropertiesDrawer}
                aria-label="Open Design Inspector"
              />
            </>
          ) : null}

          <Tooltip title="Undo (Ctrl+Z)">
            <Button
              size="small"
              icon={<UndoOutlined />}
              disabled={readOnly || !canUndo || isSaving}
              onClick={onUndo}
              aria-label="Undo"
            />
          </Tooltip>
          <Tooltip title="Redo (Ctrl+Shift+Z / Ctrl+Y)">
            <Button
              size="small"
              icon={<RedoOutlined />}
              disabled={readOnly || !canRedo || isSaving}
              onClick={onRedo}
              aria-label="Redo"
            />
          </Tooltip>

          <Divider orientation="vertical" style={{ margin: '0 2px', height: 22 }} />

          <Button
            icon={<EyeOutlined />}
            onClick={onPreview}
            aria-label="Preview email"
          >
            {isDesktop ? 'Preview' : null}
          </Button>
          <Button
            type="primary"
            icon={<SaveOutlined />}
            loading={isSaving}
            disabled={readOnly || !isDirty}
            onClick={onSave}
          >
            Save
          </Button>
        </Flex>
      </Flex>
    </Header>
  );
}
