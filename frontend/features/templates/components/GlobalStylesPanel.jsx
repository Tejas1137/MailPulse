'use client';

import {
  Button,
  Collapse,
  ColorPicker,
  Flex,
  Form,
  Input,
  Select,
  Space,
  Typography,
} from 'antd';
import {
  FONT_FAMILY_OPTIONS,
  TEMPLATE_STATUS_EDIT_OPTIONS,
} from '../constants/blockCatalog';
import { normalizeHexColor } from '../utils/designHelpers';

const WIDTH_PRESETS = ['560px', '600px', '640px'];

function ColorRow({ label, value, fallback, onChange }) {
  return (
    <Form.Item label={label} style={{ marginBottom: 12 }}>
      <Flex align="center" gap="small">
        <ColorPicker
          size="small"
          value={value && value !== 'transparent' ? value : fallback}
          onChange={(color) => onChange(normalizeHexColor(color, fallback))}
        />
        <Input
          size="small"
          value={value || ''}
          placeholder={fallback}
          onChange={(event) => onChange(event.target.value)}
        />
      </Flex>
    </Form.Item>
  );
}

export default function GlobalStylesPanel({
  templateMeta,
  globalStyles,
  readOnly,
  onUpdateMeta,
  onUpdateGlobalStyles,
}) {
  const items = [
    {
      key: 'details',
      label: <Typography.Text strong style={{ fontSize: 12 }}>Template Details</Typography.Text>,
      children: (
        <Form layout="vertical" disabled={readOnly} size="small">
          <Form.Item label="Template Name" required style={{ marginBottom: 12 }}>
            <Input
              value={templateMeta?.name || ''}
              maxLength={150}
              onChange={(event) => onUpdateMeta({ name: event.target.value })}
            />
          </Form.Item>
          <Form.Item label="Subject Line" style={{ marginBottom: 12 }}>
            <Input
              value={templateMeta?.subject || ''}
              maxLength={255}
              placeholder="Optional email subject"
              onChange={(event) => onUpdateMeta({ subject: event.target.value })}
            />
          </Form.Item>
          <Form.Item label="Preview Text" style={{ marginBottom: 12 }}>
            <Input
              value={templateMeta?.previewText || ''}
              maxLength={255}
              placeholder="Optional inbox snippet"
              onChange={(event) => onUpdateMeta({ previewText: event.target.value })}
            />
          </Form.Item>
          <Form.Item label="Status" style={{ marginBottom: 0 }}>
            <Select
              value={templateMeta?.status || 'DRAFT'}
              options={TEMPLATE_STATUS_EDIT_OPTIONS}
              onChange={(value) => onUpdateMeta({ status: value })}
            />
          </Form.Item>
        </Form>
      ),
    },
    {
      key: 'canvas',
      label: <Typography.Text strong style={{ fontSize: 12 }}>Canvas & Layout</Typography.Text>,
      children: (
        <Form layout="vertical" disabled={readOnly} size="small">
          <ColorRow
            label="Email Background"
            value={globalStyles?.backgroundColor}
            fallback="#F5F7FB"
            onChange={(value) => onUpdateGlobalStyles({ backgroundColor: value })}
          />
          <Form.Item
            label="Content Width"
            tooltip='3–4 digit px value, e.g. "600px"'
            style={{ marginBottom: 0 }}
          >
            <Flex vertical gap={6}>
              <Input
                value={globalStyles?.contentWidth || ''}
                placeholder="600px"
                onChange={(event) =>
                  onUpdateGlobalStyles({ contentWidth: event.target.value })
                }
              />
              <Space size={4}>
                {WIDTH_PRESETS.map((width) => (
                  <Button
                    key={width}
                    size="small"
                    type={globalStyles?.contentWidth === width ? 'primary' : 'default'}
                    onClick={() => onUpdateGlobalStyles({ contentWidth: width })}
                  >
                    {width}
                  </Button>
                ))}
              </Space>
            </Flex>
          </Form.Item>
        </Form>
      ),
    },
    {
      key: 'typography',
      label: <Typography.Text strong style={{ fontSize: 12 }}>Default Typography</Typography.Text>,
      children: (
        <Form layout="vertical" disabled={readOnly} size="small">
          <Form.Item label="Font Family" style={{ marginBottom: 12 }}>
            <Select
              value={globalStyles?.fontFamily || FONT_FAMILY_OPTIONS[0].value}
              options={FONT_FAMILY_OPTIONS}
              onChange={(value) => onUpdateGlobalStyles({ fontFamily: value })}
            />
          </Form.Item>
          <ColorRow
            label="Default Text Color"
            value={globalStyles?.textColor}
            fallback="#334155"
            onChange={(value) => onUpdateGlobalStyles({ textColor: value })}
          />
          <ColorRow
            label="Global Link Color"
            value={globalStyles?.linkColor}
            fallback="#4F46E5"
            onChange={(value) => onUpdateGlobalStyles({ linkColor: value })}
          />
        </Form>
      ),
    },
  ];

  return (
    <Collapse
      ghost
      size="small"
      defaultActiveKey={['details', 'canvas', 'typography']}
      items={items}
    />
  );
}
