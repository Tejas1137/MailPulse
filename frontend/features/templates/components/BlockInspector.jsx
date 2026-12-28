'use client';

import { useState } from 'react';
import {
  Alert,
  Button,
  Collapse,
  ColorPicker,
  Flex,
  Form,
  Input,
  Segmented,
  Select,
  Space,
  Typography,
} from 'antd';
import { DeleteOutlined, PictureOutlined, PlusOutlined } from '@ant-design/icons';
import {
  ALIGN_OPTIONS,
  BORDER_STYLE_OPTIONS,
  FONT_WEIGHT_OPTIONS,
  HEADING_LEVEL_OPTIONS,
  SOCIAL_NETWORK_OPTIONS,
  TEMPLATE_LIMITS,
} from '../constants/blockCatalog';
import { normalizeHexColor } from '../utils/designHelpers';
import MediaGalleryModal from './MediaGalleryModal';

function ColorField({ label, value, fallback, onChange }) {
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

function PanelLabel({ children }) {
  return (
    <Typography.Text
      strong
      style={{ fontSize: 11, letterSpacing: '0.05em', textTransform: 'uppercase' }}
    >
      {children}
    </Typography.Text>
  );
}

export default function BlockInspector({ block, readOnly, onChange }) {
  const [galleryOpen, setGalleryOpen] = useState(false);

  if (!block) return null;

  const update = (patch) => onChange(patch);

  switch (block.type) {
    case 'heading':
      return (
        <Collapse
          ghost
          size="small"
          defaultActiveKey={['content', 'typography', 'layout']}
          items={[
            {
              key: 'content',
              label: <PanelLabel>Content</PanelLabel>,
              children: (
                <Form layout="vertical" disabled={readOnly} size="small">
                  <Form.Item label="Heading Text" style={{ marginBottom: 10 }}>
                    <Input.TextArea
                      rows={3}
                      maxLength={500}
                      value={block.text ?? ''}
                      onChange={(event) => update({ text: event.target.value })}
                    />
                  </Form.Item>
                  <Form.Item label="Heading Level" style={{ marginBottom: 0 }}>
                    <Segmented
                      block
                      options={HEADING_LEVEL_OPTIONS}
                      value={block.level || 'h2'}
                      onChange={(value) => update({ level: value })}
                    />
                  </Form.Item>
                </Form>
              ),
            },
            {
              key: 'typography',
              label: <PanelLabel>Typography</PanelLabel>,
              children: (
                <Form layout="vertical" disabled={readOnly} size="small">
                  <ColorField
                    label="Text Color"
                    value={block.color}
                    fallback="#0F172A"
                    onChange={(value) => update({ color: value })}
                  />
                  <Flex gap="small">
                    <Form.Item label="Font Size" style={{ flex: 1, marginBottom: 12 }}>
                      <Input
                        value={block.fontSize || ''}
                        placeholder="24px"
                        onChange={(event) => update({ fontSize: event.target.value })}
                      />
                    </Form.Item>
                    <Form.Item label="Weight" style={{ flex: 1, marginBottom: 12 }}>
                      <Select
                        value={String(block.fontWeight || '700')}
                        options={FONT_WEIGHT_OPTIONS}
                        onChange={(value) => update({ fontWeight: value })}
                      />
                    </Form.Item>
                  </Flex>
                  <Form.Item label="Text Alignment" style={{ marginBottom: 0 }}>
                    <Segmented
                      block
                      options={ALIGN_OPTIONS}
                      value={block.align || 'left'}
                      onChange={(value) => update({ align: value })}
                    />
                  </Form.Item>
                </Form>
              ),
            },
            {
              key: 'layout',
              label: <PanelLabel>Layout</PanelLabel>,
              children: (
                <Form layout="vertical" disabled={readOnly} size="small">
                  <Form.Item label="Padding" tooltip='e.g. "12px 24px"' style={{ marginBottom: 0 }}>
                    <Input
                      value={block.padding || ''}
                      placeholder="12px 24px"
                      onChange={(event) => update({ padding: event.target.value })}
                    />
                  </Form.Item>
                </Form>
              ),
            },
          ]}
        />
      );

    case 'text':
      return (
        <Collapse
          ghost
          size="small"
          defaultActiveKey={['content', 'typography', 'layout']}
          items={[
            {
              key: 'content',
              label: <PanelLabel>Content</PanelLabel>,
              children: (
                <Form layout="vertical" disabled={readOnly} size="small">
                  <Form.Item label="Body Copy" style={{ marginBottom: 0 }}>
                    <Input.TextArea
                      rows={5}
                      maxLength={10000}
                      showCount
                      value={block.content ?? ''}
                      onChange={(event) => update({ content: event.target.value })}
                    />
                  </Form.Item>
                </Form>
              ),
            },
            {
              key: 'typography',
              label: <PanelLabel>Typography</PanelLabel>,
              children: (
                <Form layout="vertical" disabled={readOnly} size="small">
                  <ColorField
                    label="Text Color"
                    value={block.color}
                    fallback="#334155"
                    onChange={(value) => update({ color: value })}
                  />
                  <Flex gap="small">
                    <Form.Item label="Font Size" style={{ flex: 1, marginBottom: 12 }}>
                      <Input
                        value={block.fontSize || ''}
                        placeholder="14px"
                        onChange={(event) => update({ fontSize: event.target.value })}
                      />
                    </Form.Item>
                    <Form.Item label="Line Height" style={{ flex: 1, marginBottom: 12 }}>
                      <Input
                        value={block.lineHeight || ''}
                        placeholder="1.6"
                        onChange={(event) => update({ lineHeight: event.target.value })}
                      />
                    </Form.Item>
                  </Flex>
                  <Form.Item label="Text Alignment" style={{ marginBottom: 0 }}>
                    <Segmented
                      block
                      options={ALIGN_OPTIONS}
                      value={block.align || 'left'}
                      onChange={(value) => update({ align: value })}
                    />
                  </Form.Item>
                </Form>
              ),
            },
            {
              key: 'layout',
              label: <PanelLabel>Layout</PanelLabel>,
              children: (
                <Form layout="vertical" disabled={readOnly} size="small">
                  <Form.Item label="Padding" tooltip='e.g. "10px 24px"' style={{ marginBottom: 0 }}>
                    <Input
                      value={block.padding || ''}
                      placeholder="10px 24px"
                      onChange={(event) => update({ padding: event.target.value })}
                    />
                  </Form.Item>
                </Form>
              ),
            },
          ]}
        />
      );

    case 'image':
      return (
        <>
          <Collapse
            ghost
            size="small"
            defaultActiveKey={['content', 'layout', 'appearance']}
            items={[
              {
                key: 'content',
                label: <PanelLabel>Content</PanelLabel>,
                children: (
                  <Form layout="vertical" disabled={readOnly} size="small">
                    <Form.Item label="Media Library" style={{ marginBottom: 12 }}>
                      <Flex vertical gap={6}>
                        <Button
                          block
                          icon={<PictureOutlined />}
                          disabled={readOnly}
                          onClick={() => setGalleryOpen(true)}
                        >
                          {block.src ? 'Replace from Gallery' : 'Choose from Gallery'}
                        </Button>
                        {block.src ? (
                          <Button
                            block
                            size="small"
                            danger
                            icon={<DeleteOutlined />}
                            disabled={readOnly}
                            onClick={() => update({ src: '' })}
                          >
                            Remove Image
                          </Button>
                        ) : null}
                      </Flex>
                    </Form.Item>
                    <Form.Item label="Image URL" required tooltip="Must start with http:// or https://" style={{ marginBottom: 12 }}>
                      <Input
                        value={block.src || ''}
                        placeholder="https://example.com/banner.png"
                        onChange={(event) => update({ src: event.target.value })}
                      />
                    </Form.Item>
                    <Form.Item label="Alt Text" style={{ marginBottom: 12 }}>
                      <Input
                        maxLength={300}
                        value={block.alt ?? ''}
                        placeholder="Describe the image"
                        onChange={(event) => update({ alt: event.target.value })}
                      />
                    </Form.Item>
                    <Form.Item
                      label="Link / Video URL (optional)"
                      tooltip="For videos, pick a thumbnail image above and paste your YouTube or Vimeo link here."
                      style={{ marginBottom: 0 }}
                    >
                      <Input
                        value={block.href || ''}
                        placeholder="https://youtube.com/watch?v=..."
                        onChange={(event) => update({ href: event.target.value })}
                      />
                    </Form.Item>
                  </Form>
                ),
              },
              {
                key: 'layout',
                label: <PanelLabel>Layout</PanelLabel>,
                children: (
                  <Form layout="vertical" disabled={readOnly} size="small">
                    <Form.Item label="Width (optional)" tooltip='e.g. "100%" or "400px"' style={{ marginBottom: 12 }}>
                      <Input
                        value={block.width || ''}
                        placeholder="100%"
                        onChange={(event) => update({ width: event.target.value })}
                      />
                    </Form.Item>
                    <Form.Item label="Alignment" style={{ marginBottom: 12 }}>
                      <Segmented
                        block
                        options={ALIGN_OPTIONS}
                        value={block.align || 'center'}
                        onChange={(value) => update({ align: value })}
                      />
                    </Form.Item>
                    <Form.Item label="Padding" tooltip='e.g. "12px 24px"' style={{ marginBottom: 0 }}>
                      <Input
                        value={block.padding || ''}
                        placeholder="12px 24px"
                        onChange={(event) => update({ padding: event.target.value })}
                      />
                    </Form.Item>
                  </Form>
                ),
              },
              {
                key: 'appearance',
                label: <PanelLabel>Appearance</PanelLabel>,
                children: (
                  <Form layout="vertical" disabled={readOnly} size="small">
                    <Form.Item label="Border Radius" tooltip='e.g. "0px" or "8px"' style={{ marginBottom: 0 }}>
                      <Input
                        value={block.borderRadius || ''}
                        placeholder="0px"
                        onChange={(event) => update({ borderRadius: event.target.value })}
                      />
                    </Form.Item>
                  </Form>
                ),
              },
            ]}
          />
          <MediaGalleryModal
            open={galleryOpen}
            currentUrl={block.src}
            onClose={() => setGalleryOpen(false)}
            onSelect={({ url, alt }) => {
              const patch = { src: url };
              if (!block.alt?.trim() && alt) {
                patch.alt = alt;
              }
              update(patch);
            }}
          />
        </>
      );

    case 'button':
      return (
        <Collapse
          ghost
          size="small"
          defaultActiveKey={['content', 'appearance', 'layout']}
          items={[
            {
              key: 'content',
              label: <PanelLabel>Content</PanelLabel>,
              children: (
                <Form layout="vertical" disabled={readOnly} size="small">
                  <Form.Item label="Button Label" required style={{ marginBottom: 12 }}>
                    <Input
                      maxLength={120}
                      value={block.label ?? ''}
                      onChange={(event) => update({ label: event.target.value })}
                    />
                  </Form.Item>
                  <Form.Item label="Destination URL" required tooltip="http://, https://, or mailto:" style={{ marginBottom: 0 }}>
                    <Input
                      value={block.href || ''}
                      placeholder="https://example.com"
                      onChange={(event) => update({ href: event.target.value })}
                    />
                  </Form.Item>
                </Form>
              ),
            },
            {
              key: 'appearance',
              label: <PanelLabel>Appearance</PanelLabel>,
              children: (
                <Form layout="vertical" disabled={readOnly} size="small">
                  <ColorField
                    label="Background Color"
                    value={block.backgroundColor}
                    fallback="#4F46E5"
                    onChange={(value) => update({ backgroundColor: value })}
                  />
                  <ColorField
                    label="Text Color"
                    value={block.color}
                    fallback="#FFFFFF"
                    onChange={(value) => update({ color: value })}
                  />
                  <Flex gap="small">
                    <Form.Item label="Radius" style={{ flex: 1, marginBottom: 0 }}>
                      <Input
                        value={block.borderRadius || ''}
                        placeholder="8px"
                        onChange={(event) => update({ borderRadius: event.target.value })}
                      />
                    </Form.Item>
                    <Form.Item label="Font Size" style={{ flex: 1, marginBottom: 0 }}>
                      <Input
                        value={block.fontSize || ''}
                        placeholder="14px"
                        onChange={(event) => update({ fontSize: event.target.value })}
                      />
                    </Form.Item>
                  </Flex>
                </Form>
              ),
            },
            {
              key: 'layout',
              label: <PanelLabel>Layout</PanelLabel>,
              children: (
                <Form layout="vertical" disabled={readOnly} size="small">
                  <Form.Item label="Alignment" style={{ marginBottom: 12 }}>
                    <Segmented
                      block
                      options={ALIGN_OPTIONS}
                      value={block.align || 'center'}
                      onChange={(value) => update({ align: value })}
                    />
                  </Form.Item>
                  <Form.Item label="Inner Padding" tooltip='e.g. "12px 24px"' style={{ marginBottom: 12 }}>
                    <Input
                      value={block.innerPadding || ''}
                      placeholder="12px 24px"
                      onChange={(event) => update({ innerPadding: event.target.value })}
                    />
                  </Form.Item>
                  <Form.Item label="Outer Padding" tooltip='e.g. "16px 24px"' style={{ marginBottom: 0 }}>
                    <Input
                      value={block.padding || ''}
                      placeholder="16px 24px"
                      onChange={(event) => update({ padding: event.target.value })}
                    />
                  </Form.Item>
                </Form>
              ),
            },
          ]}
        />
      );

    case 'divider':
      return (
        <Collapse
          ghost
          size="small"
          defaultActiveKey={['appearance', 'layout']}
          items={[
            {
              key: 'appearance',
              label: <PanelLabel>Appearance</PanelLabel>,
              children: (
                <Form layout="vertical" disabled={readOnly} size="small">
                  <ColorField
                    label="Line Color"
                    value={block.color}
                    fallback="#E2E8F0"
                    onChange={(value) => update({ color: value })}
                  />
                  <Flex gap="small">
                    <Form.Item label="Thickness" style={{ flex: 1, marginBottom: 0 }}>
                      <Input
                        value={block.borderWidth || ''}
                        placeholder="1px"
                        onChange={(event) => update({ borderWidth: event.target.value })}
                      />
                    </Form.Item>
                    <Form.Item label="Style" style={{ flex: 1, marginBottom: 0 }}>
                      <Select
                        value={block.borderStyle || 'solid'}
                        options={BORDER_STYLE_OPTIONS}
                        onChange={(value) => update({ borderStyle: value })}
                      />
                    </Form.Item>
                  </Flex>
                </Form>
              ),
            },
            {
              key: 'layout',
              label: <PanelLabel>Layout</PanelLabel>,
              children: (
                <Form layout="vertical" disabled={readOnly} size="small">
                  <Form.Item label="Width" tooltip='e.g. "100%" or "300px"' style={{ marginBottom: 12 }}>
                    <Input
                      value={block.width || ''}
                      placeholder="100%"
                      onChange={(event) => update({ width: event.target.value })}
                    />
                  </Form.Item>
                  <Form.Item label="Padding" tooltip='e.g. "12px 24px"' style={{ marginBottom: 0 }}>
                    <Input
                      value={block.padding || ''}
                      placeholder="12px 24px"
                      onChange={(event) => update({ padding: event.target.value })}
                    />
                  </Form.Item>
                </Form>
              ),
            },
          ]}
        />
      );

    case 'spacer':
      return (
        <Collapse
          ghost
          size="small"
          defaultActiveKey={['layout']}
          items={[
            {
              key: 'layout',
              label: <PanelLabel>Layout</PanelLabel>,
              children: (
                <Form layout="vertical" disabled={readOnly} size="small">
                  <Form.Item label="Height" tooltip='e.g. "24px" or "48px"' style={{ marginBottom: 0 }}>
                    <Flex vertical gap={6}>
                      <Input
                        value={block.height || ''}
                        placeholder="24px"
                        onChange={(event) => update({ height: event.target.value })}
                      />
                      <Space size={4} wrap>
                        {['12px', '24px', '36px', '48px'].map((h) => (
                          <Button
                            key={h}
                            size="small"
                            type={block.height === h ? 'primary' : 'default'}
                            onClick={() => update({ height: h })}
                          >
                            {h}
                          </Button>
                        ))}
                      </Space>
                    </Flex>
                  </Form.Item>
                </Form>
              ),
            },
          ]}
        />
      );

    case 'social': {
      const links = Array.isArray(block.links) ? block.links : [];

      const updateLink = (idx, patch) => {
        const nextLinks = links.map((item, i) => (i === idx ? { ...item, ...patch } : item));
        update({ links: nextLinks });
      };

      const addLink = () => {
        if (links.length >= TEMPLATE_LIMITS.MAX_SOCIAL_LINKS) return;
        update({
          links: [
            ...links,
            { network: 'web', url: 'https://example.com', label: 'Website' },
          ],
        });
      };

      const removeLink = (idx) => {
        if (links.length <= 1) return;
        update({ links: links.filter((_, i) => i !== idx) });
      };

      return (
        <Collapse
          ghost
          size="small"
          defaultActiveKey={['content', 'layout']}
          items={[
            {
              key: 'content',
              label: <PanelLabel>Social Links ({links.length}/{TEMPLATE_LIMITS.MAX_SOCIAL_LINKS})</PanelLabel>,
              children: (
                <Flex vertical gap="small">
                  {links.map((link, idx) => (
                    <Flex
                      key={idx}
                      vertical
                      gap={6}
                      style={{
                        padding: 10,
                        borderRadius: 8,
                        backgroundColor: '#F8FAFC',
                        border: '1px solid #E2E8F0',
                      }}
                    >
                      <Flex align="center" justify="space-between">
                        <Typography.Text strong style={{ fontSize: 12 }}>
                          Link {idx + 1}
                        </Typography.Text>
                        <Button
                          size="small"
                          type="text"
                          danger
                          icon={<DeleteOutlined />}
                          disabled={readOnly || links.length <= 1}
                          onClick={() => removeLink(idx)}
                          aria-label={`Remove link ${idx + 1}`}
                        />
                      </Flex>
                      <Select
                        size="small"
                        disabled={readOnly}
                        style={{ width: '100%' }}
                        value={link.network || 'web'}
                        options={SOCIAL_NETWORK_OPTIONS}
                        onChange={(value) => updateLink(idx, { network: value })}
                      />
                      <Input
                        size="small"
                        disabled={readOnly}
                        value={link.url || ''}
                        placeholder="https://example.com"
                        onChange={(event) => updateLink(idx, { url: event.target.value })}
                      />
                      <Input
                        size="small"
                        disabled={readOnly}
                        maxLength={40}
                        value={link.label || ''}
                        placeholder="Optional label"
                        onChange={(event) => updateLink(idx, { label: event.target.value })}
                      />
                    </Flex>
                  ))}
                  <Button
                    block
                    size="small"
                    icon={<PlusOutlined />}
                    disabled={readOnly || links.length >= TEMPLATE_LIMITS.MAX_SOCIAL_LINKS}
                    onClick={addLink}
                  >
                    Add Social Link
                  </Button>
                </Flex>
              ),
            },
            {
              key: 'layout',
              label: <PanelLabel>Layout</PanelLabel>,
              children: (
                <Form layout="vertical" disabled={readOnly} size="small">
                  <Form.Item label="Alignment" style={{ marginBottom: 12 }}>
                    <Segmented
                      block
                      options={ALIGN_OPTIONS}
                      value={block.align || 'center'}
                      onChange={(value) => update({ align: value })}
                    />
                  </Form.Item>
                  <Form.Item label="Icon Size" style={{ marginBottom: 12 }}>
                    <Input
                      value={block.iconSize || ''}
                      placeholder="24px"
                      onChange={(event) => update({ iconSize: event.target.value })}
                    />
                  </Form.Item>
                  <Form.Item label="Padding" style={{ marginBottom: 0 }}>
                    <Input
                      value={block.padding || ''}
                      placeholder="12px 24px"
                      onChange={(event) => update({ padding: event.target.value })}
                    />
                  </Form.Item>
                </Form>
              ),
            },
          ]}
        />
      );
    }

    case 'html':
      return (
        <Flex vertical gap="small" style={{ padding: '0 8px' }}>
          <Alert
            type="info"
            showIcon
            title="Server-side sanitization"
            description="Scripts, iframes, and event handlers are stripped automatically on save."
          />
          <Form layout="vertical" disabled={readOnly} size="small">
            <Form.Item label="HTML Content" style={{ marginBottom: 0 }}>
              <Input.TextArea
                rows={12}
                maxLength={TEMPLATE_LIMITS.MAX_CUSTOM_HTML_CHARS}
                showCount
                value={block.content ?? ''}
                onChange={(event) => update({ content: event.target.value })}
              />
            </Form.Item>
          </Form>
        </Flex>
      );

    default:
      return (
        <Typography.Text type="secondary">
          No editable properties available for this element.
        </Typography.Text>
      );
  }
}
