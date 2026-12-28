'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Card,
  Col,
  Divider,
  Flex,
  Form,
  Input,
  Modal,
  Row,
  Segmented,
  Space,
  Tag,
  Typography,
} from 'antd';
import {
  AppstoreOutlined,
  CheckCircleFilled,
  PlusSquareOutlined,
} from '@ant-design/icons';
import {
  BLUEPRINT_CATEGORIES,
  STARTER_BLUEPRINTS,
  getBlueprintDesign,
} from '@/features/templates/constants/starterBlueprints';
import {
  applyFieldErrorsToForm,
  getUserFriendlyErrorMessage,
} from '@/utils/handleApiError';
import TemplateThumbnailPreview from './TemplateThumbnailPreview';

const ALLOWED_FORM_FIELDS = ['name', 'subject', 'previewText'];

const MODE_OPTIONS = [
  { label: 'Blank Canvas', value: 'blank', icon: <PlusSquareOutlined /> },
  { label: 'Start with a Template', value: 'template', icon: <AppstoreOutlined /> },
];

export default function CreateTemplateModal({
  open,
  initialBlueprint = 'blank',
  isSubmitting,
  onCancel,
  onCreate,
}) {
  const [form] = Form.useForm();
  const [mode, setMode] = useState('blank');
  const [selectedBlueprint, setSelectedBlueprint] = useState('blank');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [submitError, setSubmitError] = useState('');

  const templateBlueprints = useMemo(
    () => STARTER_BLUEPRINTS.filter((item) => item.key !== 'blank'),
    [],
  );

  const visibleBlueprints = useMemo(() => {
    if (categoryFilter === 'all') return templateBlueprints;
    return templateBlueprints.filter((item) => item.category === categoryFilter);
  }, [categoryFilter, templateBlueprints]);

  useEffect(() => {
    if (open) {
      form.resetFields();
      const targetKey = initialBlueprint || 'blank';
      setSelectedBlueprint(targetKey);
      setMode(targetKey === 'blank' ? 'blank' : 'template');
      setCategoryFilter('all');
      setSubmitError('');
    }
  }, [open, initialBlueprint, form]);

  const handleModeChange = (nextMode) => {
    setMode(nextMode);
    if (nextMode === 'blank') {
      setSelectedBlueprint('blank');
    } else if (selectedBlueprint === 'blank' && templateBlueprints[0]) {
      setSelectedBlueprint(templateBlueprints[0].key);
    }
  };

  const handleFinish = async (values) => {
    if (isSubmitting) return;
    setSubmitError('');

    const payload = {
      name: values.name.trim(),
      subject: values.subject?.trim() || null,
      previewText: values.previewText?.trim() || null,
      status: 'DRAFT',
      designJson: getBlueprintDesign(selectedBlueprint),
    };

    try {
      await onCreate(payload);
    } catch (error) {
      const unmapped = applyFieldErrorsToForm(form, error, ALLOWED_FORM_FIELDS);
      if (unmapped.length > 0) {
        setSubmitError(unmapped.map((item) => item.message).join(' '));
      } else {
        setSubmitError(
          getUserFriendlyErrorMessage(
            error,
            'Could not create the email template. Please try again.',
          ),
        );
      }
    }
  };

  return (
    <Modal
      open={open}
      title={
        <Flex vertical gap={2}>
          <Typography.Title level={4} style={{ margin: 0 }}>
            Create New Email
          </Typography.Title>
          <Typography.Text type="secondary" style={{ fontWeight: 400, fontSize: 13 }}>
            Name your email and choose whether to start from scratch or a designed layout.
          </Typography.Text>
        </Flex>
      }
      okText="Create & Open Editor"
      cancelText="Cancel"
      width={860}
      confirmLoading={isSubmitting}
      mask={{ closable: !isSubmitting }}
      closable={!isSubmitting}
      onCancel={onCancel}
      onOk={() => form.submit()}
      destroyOnHidden
    >
      <Flex vertical gap="middle" style={{ paddingTop: 8 }}>
        {submitError ? (
          <Alert
            type="error"
            showIcon
            title="Unable to create template"
            description={submitError}
          />
        ) : null}

        <Form form={form} layout="vertical" onFinish={handleFinish} requiredMark="optional">
          <Row gutter={[16, 0]}>
            <Col xs={24} md={10}>
              <Form.Item
                name="name"
                label="Template Name"
                rules={[
                  { required: true, whitespace: true, message: 'Please enter a template name.' },
                  { max: 150, message: 'Template name must be at most 150 characters.' },
                ]}
              >
                <Input placeholder="e.g., Q1 Product Newsletter" maxLength={150} />
              </Form.Item>
            </Col>
            <Col xs={24} md={7}>
              <Form.Item
                name="subject"
                label="Default Subject"
                rules={[{ max: 255, message: 'Subject must be at most 255 characters.' }]}
              >
                <Input placeholder="Optional subject line" maxLength={255} />
              </Form.Item>
            </Col>
            <Col xs={24} md={7}>
              <Form.Item
                name="previewText"
                label="Preview Text"
                rules={[{ max: 255, message: 'Preview text must be at most 255 characters.' }]}
              >
                <Input placeholder="Optional inbox snippet" maxLength={255} />
              </Form.Item>
            </Col>
          </Row>
        </Form>

        <Divider style={{ margin: 0 }} plain />

        <Flex align="center" justify="space-between" wrap="wrap" gap="small">
          <Segmented
            value={mode}
            options={MODE_OPTIONS}
            onChange={handleModeChange}
          />
          {mode === 'template' ? (
            <Typography.Text type="secondary" style={{ fontSize: 13 }}>
              {visibleBlueprints.length} starter {visibleBlueprints.length === 1 ? 'layout' : 'layouts'}
            </Typography.Text>
          ) : null}
        </Flex>

        {mode === 'blank' ? (
          <Card
            size="small"
            style={{
              borderColor: '#4F46E5',
              borderWidth: 2,
              borderRadius: 12,
              overflow: 'hidden',
            }}
            styles={{ body: { padding: 0 } }}
          >
            <Row align="middle">
              <Col xs={24} sm={11}>
                <TemplateThumbnailPreview blueprintKey="blank" />
              </Col>
              <Col xs={24} sm={13}>
                <Flex vertical gap="small" style={{ padding: '20px 24px' }}>
                  <Space size="small">
                    <Tag color="geekblue" style={{ margin: 0 }}>
                      Blank Canvas
                    </Tag>
                    <CheckCircleFilled style={{ color: '#4F46E5' }} />
                  </Space>
                  <Typography.Title level={5} style={{ margin: 0 }}>
                    Full creative freedom from scratch
                  </Typography.Title>
                  <Typography.Text type="secondary">
                    Begin with a clean, responsive 600px single-column section. Drag in headings,
                    text, images, buttons, dividers, spacers, social links, or custom HTML inside
                    the visual editor.
                  </Typography.Text>
                </Flex>
              </Col>
            </Row>
          </Card>
        ) : (
          <Flex vertical gap="middle">
            <Flex wrap="wrap" gap="small">
              {BLUEPRINT_CATEGORIES.map((category) => (
                <Tag.CheckableTag
                  key={category.key}
                  checked={categoryFilter === category.key}
                  onChange={() => setCategoryFilter(category.key)}
                  style={{
                    padding: '4px 12px',
                    borderRadius: 16,
                    border:
                      categoryFilter === category.key
                        ? '1px solid #4F46E5'
                        : '1px solid #E2E8F0',
                  }}
                >
                  {category.label}
                </Tag.CheckableTag>
              ))}
            </Flex>

            <Row gutter={[12, 12]}>
              {visibleBlueprints.map((blueprint) => {
                const isSelected = selectedBlueprint === blueprint.key;
                return (
                  <Col key={blueprint.key} xs={24} sm={12} md={8}>
                    <Card
                      size="small"
                      hoverable
                      onClick={() => setSelectedBlueprint(blueprint.key)}
                      cover={<TemplateThumbnailPreview blueprintKey={blueprint.key} compact />}
                      styles={{ body: { padding: '12px' } }}
                      style={{
                        borderRadius: 10,
                        overflow: 'hidden',
                        borderColor: isSelected ? '#4F46E5' : undefined,
                        borderWidth: isSelected ? 2 : 1,
                        height: '100%',
                      }}
                    >
                      <Flex vertical gap={4}>
                        <Flex align="center" justify="space-between" gap="small">
                          <Typography.Text strong ellipsis>
                            {blueprint.title}
                          </Typography.Text>
                          {isSelected ? (
                            <CheckCircleFilled style={{ color: '#4F46E5' }} />
                          ) : null}
                        </Flex>
                        <Space size={4}>
                          <Tag color={isSelected ? 'geekblue' : 'default'} style={{ margin: 0 }}>
                            {blueprint.categoryLabel}
                          </Tag>
                        </Space>
                        <Typography.Text
                          type="secondary"
                          style={{ fontSize: 12, lineHeight: '17px' }}
                        >
                          {blueprint.description}
                        </Typography.Text>
                      </Flex>
                    </Card>
                  </Col>
                );
              })}
            </Row>
          </Flex>
        )}
      </Flex>
    </Modal>
  );
}
