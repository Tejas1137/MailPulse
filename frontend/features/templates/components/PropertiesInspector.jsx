'use client';

import {
  Button,
  Collapse,
  ColorPicker,
  Flex,
  Form,
  Input,
  Popconfirm,
  Select,
  Space,
  Tag,
  Tooltip,
  Typography,
} from 'antd';
import { BgColorsOutlined, CopyOutlined, DeleteOutlined } from '@ant-design/icons';
import {
  SECTION_ROLE_OPTIONS,
  VERTICAL_ALIGN_OPTIONS,
} from '../constants/blockCatalog';
import { findSelectedNode, normalizeHexColor } from '../utils/designHelpers';
import GlobalStylesPanel from './GlobalStylesPanel';
import BlockInspector from './BlockInspector';

export default function PropertiesInspector({
  templateMeta,
  designJson,
  selectedNode,
  readOnly,
  onSelectGlobal,
  onUpdateMeta,
  onUpdateGlobalStyles,
  onUpdateSection,
  onUpdateColumn,
  onUpdateBlock,
  onDuplicateSection,
  onDeleteSection,
  onDuplicateBlock,
  onDeleteBlock,
}) {
  const resolved = findSelectedNode(designJson, selectedNode);

  const renderBadge = () => {
    if (resolved.kind === 'block') return <Tag color="geekblue" style={{ margin: 0 }}>{resolved.block.type}</Tag>;
    if (resolved.kind === 'column') return <Tag color="geekblue" style={{ margin: 0 }}>Column</Tag>;
    if (resolved.kind === 'section') return <Tag color="geekblue" style={{ margin: 0 }}>Section</Tag>;
    return <Tag style={{ margin: 0 }}>Global</Tag>;
  };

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
        align="center"
        justify="space-between"
        style={{
          padding: '14px 14px 12px',
          borderBottom: '1px solid #E2E8F0',
          backgroundColor: '#FFFFFF',
        }}
      >
        <Space size={8}>
          <Typography.Text strong style={{ fontSize: 14, color: '#0F172A' }}>
            Design Inspector
          </Typography.Text>
          {renderBadge()}
        </Space>

        <Space size={2}>
          {resolved.kind !== 'global' ? (
            <Tooltip title="Global Design">
              <Button
                size="small"
                type="text"
                icon={<BgColorsOutlined />}
                onClick={onSelectGlobal}
                aria-label="Switch to Global Design"
              />
            </Tooltip>
          ) : null}

          {!readOnly && resolved.kind === 'section' ? (
            <>
              <Tooltip title="Duplicate section">
                <Button
                  size="small"
                  type="text"
                  icon={<CopyOutlined />}
                  onClick={() => onDuplicateSection(resolved.section.id)}
                  aria-label="Duplicate selected section"
                />
              </Tooltip>
              <Popconfirm
                title="Delete this section?"
                okText="Delete"
                okButtonProps={{ danger: true }}
                onConfirm={() => onDeleteSection(resolved.section.id)}
              >
                <Button
                  size="small"
                  type="text"
                  danger
                  icon={<DeleteOutlined />}
                  aria-label="Delete selected section"
                />
              </Popconfirm>
            </>
          ) : null}

          {!readOnly && resolved.kind === 'block' ? (
            <>
              <Tooltip title="Duplicate block">
                <Button
                  size="small"
                  type="text"
                  icon={<CopyOutlined />}
                  onClick={() =>
                    onDuplicateBlock(
                      resolved.section.id,
                      resolved.column.id,
                      resolved.block.id,
                    )
                  }
                  aria-label="Duplicate selected block"
                />
              </Tooltip>
              <Popconfirm
                title="Delete this block?"
                okText="Delete"
                okButtonProps={{ danger: true }}
                onConfirm={() =>
                  onDeleteBlock(
                    resolved.section.id,
                    resolved.column.id,
                    resolved.block.id,
                  )
                }
              >
                <Button
                  size="small"
                  type="text"
                  danger
                  icon={<DeleteOutlined />}
                  aria-label="Delete selected block"
                />
              </Popconfirm>
            </>
          ) : null}
        </Space>
      </Flex>

      {/* Scrollable property panels */}
      <div
        style={{
          padding: '8px 6px 16px',
          overflowY: 'auto',
          maxHeight: 'calc(100vh - 170px)',
        }}
      >
        {resolved.kind === 'global' ? (
          <GlobalStylesPanel
            templateMeta={templateMeta}
            globalStyles={designJson?.globalStyles}
            readOnly={readOnly}
            onUpdateMeta={onUpdateMeta}
            onUpdateGlobalStyles={onUpdateGlobalStyles}
          />
        ) : resolved.kind === 'section' ? (
          <Collapse
            ghost
            size="small"
            defaultActiveKey={['layout', 'appearance']}
            items={[
              {
                key: 'layout',
                label: (
                  <Typography.Text strong style={{ fontSize: 11, textTransform: 'uppercase' }}>
                    Layout
                  </Typography.Text>
                ),
                children: (
                  <Form layout="vertical" disabled={readOnly} size="small">
                    <Form.Item label="Section Role" style={{ marginBottom: 12 }}>
                      <Select
                        value={resolved.section.role || 'body'}
                        options={SECTION_ROLE_OPTIONS}
                        onChange={(value) =>
                          onUpdateSection(resolved.section.id, { role: value })
                        }
                      />
                    </Form.Item>
                    <Form.Item label="Padding" tooltip='e.g. "20px 0px"' style={{ marginBottom: 0 }}>
                      <Input
                        value={resolved.section.padding || ''}
                        placeholder="20px 0px"
                        onChange={(event) =>
                          onUpdateSection(resolved.section.id, {
                            padding: event.target.value,
                          })
                        }
                      />
                    </Form.Item>
                  </Form>
                ),
              },
              {
                key: 'appearance',
                label: (
                  <Typography.Text strong style={{ fontSize: 11, textTransform: 'uppercase' }}>
                    Appearance
                  </Typography.Text>
                ),
                children: (
                  <Form layout="vertical" disabled={readOnly} size="small">
                    <Form.Item label="Background Color" style={{ marginBottom: 0 }}>
                      <Flex align="center" gap="small">
                        <ColorPicker
                          size="small"
                          value={
                            resolved.section.backgroundColor &&
                            resolved.section.backgroundColor !== 'transparent'
                              ? resolved.section.backgroundColor
                              : '#FFFFFF'
                          }
                          onChange={(color) =>
                            onUpdateSection(resolved.section.id, {
                              backgroundColor: normalizeHexColor(color, '#FFFFFF'),
                            })
                          }
                        />
                        <Input
                          value={resolved.section.backgroundColor || ''}
                          placeholder="#FFFFFF"
                          onChange={(event) =>
                            onUpdateSection(resolved.section.id, {
                              backgroundColor: event.target.value,
                            })
                          }
                        />
                      </Flex>
                    </Form.Item>
                  </Form>
                ),
              },
            ]}
          />
        ) : resolved.kind === 'column' ? (
          <Collapse
            ghost
            size="small"
            defaultActiveKey={['layout', 'appearance']}
            items={[
              {
                key: 'layout',
                label: (
                  <Typography.Text strong style={{ fontSize: 11, textTransform: 'uppercase' }}>
                    Layout
                  </Typography.Text>
                ),
                children: (
                  <Form layout="vertical" disabled={readOnly} size="small">
                    <Form.Item label="Width (optional)" tooltip='e.g. "50%" or "300px"' style={{ marginBottom: 12 }}>
                      <Input
                        value={resolved.column.width || ''}
                        placeholder="100%"
                        onChange={(event) =>
                          onUpdateColumn(resolved.section.id, resolved.column.id, {
                            width: event.target.value,
                          })
                        }
                      />
                    </Form.Item>
                    <Form.Item label="Padding (optional)" tooltip='e.g. "0px 12px"' style={{ marginBottom: 12 }}>
                      <Input
                        value={resolved.column.padding || ''}
                        placeholder="0px 12px"
                        onChange={(event) =>
                          onUpdateColumn(resolved.section.id, resolved.column.id, {
                            padding: event.target.value,
                          })
                        }
                      />
                    </Form.Item>
                    <Form.Item label="Vertical Alignment (optional)" style={{ marginBottom: 0 }}>
                      <Select
                        allowClear
                        placeholder="Default"
                        value={resolved.column.verticalAlign || undefined}
                        options={VERTICAL_ALIGN_OPTIONS}
                        onChange={(value) =>
                          onUpdateColumn(resolved.section.id, resolved.column.id, {
                            verticalAlign: value || undefined,
                          })
                        }
                      />
                    </Form.Item>
                  </Form>
                ),
              },
              {
                key: 'appearance',
                label: (
                  <Typography.Text strong style={{ fontSize: 11, textTransform: 'uppercase' }}>
                    Appearance
                  </Typography.Text>
                ),
                children: (
                  <Form layout="vertical" disabled={readOnly} size="small">
                    <Form.Item label="Background Color (optional)" style={{ marginBottom: 0 }}>
                      <Flex align="center" gap="small">
                        <ColorPicker
                          size="small"
                          value={
                            resolved.column.backgroundColor &&
                            resolved.column.backgroundColor !== 'transparent'
                              ? resolved.column.backgroundColor
                              : '#FFFFFF'
                          }
                          onChange={(color) =>
                            onUpdateColumn(resolved.section.id, resolved.column.id, {
                              backgroundColor: normalizeHexColor(color, '#FFFFFF'),
                            })
                          }
                        />
                        <Input
                          value={resolved.column.backgroundColor || ''}
                          placeholder="transparent"
                          onChange={(event) =>
                            onUpdateColumn(resolved.section.id, resolved.column.id, {
                              backgroundColor: event.target.value,
                            })
                          }
                        />
                      </Flex>
                    </Form.Item>
                  </Form>
                ),
              },
            ]}
          />
        ) : (
          <BlockInspector
            block={resolved.block}
            readOnly={readOnly}
            onChange={(patch) =>
              onUpdateBlock(
                resolved.section.id,
                resolved.column.id,
                resolved.block.id,
                patch,
              )
            }
          />
        )}
      </div>
    </Flex>
  );
}
