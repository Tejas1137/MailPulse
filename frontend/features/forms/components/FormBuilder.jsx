'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Alert,
  Button,
  Card,
  Col,
  Divider,
  Form,
  Input,
  InputNumber,
  Popconfirm,
  Row,
  Select,
  Space,
  Spin,
  Switch,
  Tabs,
  Tag,
  Typography,
  message,
} from 'antd';
import {
  ArrowDownOutlined,
  ArrowLeftOutlined,
  ArrowUpOutlined,
  BarChartOutlined,
  CheckCircleOutlined,
  CopyOutlined,
  DeleteOutlined,
  InboxOutlined,
  PauseCircleOutlined,
  PlayCircleOutlined,
  PlusOutlined,
  SaveOutlined,
} from '@ant-design/icons';
import { ROUTES } from '@/constants/routes';
import {
  useArchiveForm,
  useCreateForm,
  useFormDetail,
  useFormsMetadata,
  usePauseForm,
  usePublishForm,
  useUpdateForm,
  useValidateForm,
} from '@/hooks/useForms';
import { FIELD_TYPE_LABELS, FormStatusTag } from './FormStatusTag';
import PublicFormRenderer from './PublicFormRenderer';

const { Title, Text } = Typography;

const DEFAULT_FIELDS = [
  {
    key: 'email',
    type: 'EMAIL',
    label: 'Email Address',
    placeholder: 'you@company.com',
    required: true,
    mappingTarget: 'contact',
    mappingKey: 'email',
    options: [],
  },
  {
    key: 'first_name',
    type: 'FIRST_NAME',
    label: 'First Name',
    placeholder: 'Jane',
    required: false,
    mappingTarget: 'contact',
    mappingKey: 'firstName',
    options: [],
  },
];

function slugify(str) {
  return String(str || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

function makeFieldKey(type) {
  return `${type.toLowerCase()}_${Math.random().toString(36).slice(2, 6)}`;
}

export default function FormBuilder({ formId = null }) {
  const router = useRouter();
  const isNew = !formId;

  const metaQuery = useFormsMetadata();
  const detailQuery = useFormDetail(formId, { enabled: !isNew });
  const createMutation = useCreateForm();
  const updateMutation = useUpdateForm();
  const validateMutation = useValidateForm();
  const publishMutation = usePublishForm();
  const pauseMutation = usePauseForm();
  const archiveMutation = useArchiveForm();

  const [name, setName] = useState('');
  const [publicSlug, setPublicSlug] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);
  const [heading, setHeading] = useState('Join our newsletter');
  const [description, setDescription] = useState('Get product updates and marketing tips delivered to your inbox.');
  const [submitButtonLabel, setSubmitButtonLabel] = useState('Subscribe');
  const [successMessage, setSuccessMessage] = useState('Thank you for subscribing!');
  const [redirectUrl, setRedirectUrl] = useState('');
  const [fieldsConfig, setFieldsConfig] = useState(DEFAULT_FIELDS);
  const [consentConfig, setConsentConfig] = useState({
    enabled: true,
    required: false,
    checkboxText: 'I agree to receive marketing emails and updates.',
    version: 'v1',
  });
  const [styleConfig, setStyleConfig] = useState({
    primaryColor: '#4F46E5',
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    maxWidth: 560,
    buttonFullWidth: true,
  });
  const [targetListId, setTargetListId] = useState(null);
  const [tagIds, setTagIds] = useState([]);
  const [includeCatchAll, setIncludeCatchAll] = useState(true);
  const [doubleOptInEnabled, setDoubleOptInEnabled] = useState(false);
  const [validationResult, setValidationResult] = useState(null);
  const [newFieldType, setNewFieldType] = useState('TEXT');

  const resources = metaQuery.data?.resources || {};
  const existing = detailQuery.data;
  const status = existing?.status || 'DRAFT';
  const isArchived = !isNew && status === 'ARCHIVED';

  useEffect(() => {
    if (existing) {
      setName(existing.name || '');
      setPublicSlug(existing.publicSlug || '');
      setSlugTouched(true);
      setHeading(existing.heading || '');
      setDescription(existing.description || '');
      setSubmitButtonLabel(existing.submitButtonLabel || 'Subscribe');
      setSuccessMessage(existing.successMessage || 'Thank you for subscribing!');
      setRedirectUrl(existing.redirectUrl || '');
      setFieldsConfig(
        Array.isArray(existing.fieldsConfig) && existing.fieldsConfig.length > 0
          ? existing.fieldsConfig
          : DEFAULT_FIELDS,
      );
      setConsentConfig(
        existing.consentConfig || {
          enabled: true,
          required: false,
          checkboxText: 'I agree to receive marketing emails and updates.',
          version: 'v1',
        },
      );
      setStyleConfig(
        existing.styleConfig || {
          primaryColor: '#4F46E5',
          backgroundColor: '#FFFFFF',
          borderRadius: 12,
          maxWidth: 560,
          buttonFullWidth: true,
        },
      );
      setTargetListId(existing.targetListId || null);
      setTagIds(Array.isArray(existing.tagIds) ? existing.tagIds : []);
      setIncludeCatchAll(existing.includeCatchAll !== false);
      setDoubleOptInEnabled(Boolean(existing.doubleOptInEnabled));
    }
  }, [existing]);

  const handleNameChange = (val) => {
    setName(val);
    if (isNew && !slugTouched) {
      setPublicSlug(slugify(val));
    }
  };

  const addField = () => {
    const defaultMappingMap = {
      FIRST_NAME: ['contact', 'firstName'],
      LAST_NAME: ['contact', 'lastName'],
      EMAIL: ['contact', 'email'],
      PHONE: ['contact', 'phone'],
    };
    const [mappingTarget, mappingKey] = defaultMappingMap[newFieldType] || ['none', null];
    setFieldsConfig((prev) => [
      ...prev,
      {
        key: makeFieldKey(newFieldType),
        type: newFieldType,
        label: FIELD_TYPE_LABELS[newFieldType] || newFieldType,
        placeholder: '',
        required: newFieldType === 'EMAIL',
        mappingTarget,
        mappingKey,
        options: ['DROPDOWN', 'RADIO'].includes(newFieldType) ? ['Option 1', 'Option 2'] : [],
      },
    ]);
  };

  const updateField = (idx, patch) => {
    setFieldsConfig((prev) => prev.map((f, i) => (i === idx ? { ...f, ...patch } : f)));
  };

  const removeField = (idx) => {
    const target = fieldsConfig[idx];
    if (target?.type === 'EMAIL') {
      message.warning('Every signup form must keep its Email field.');
      return;
    }
    setFieldsConfig((prev) => prev.filter((_, i) => i !== idx));
  };

  const moveField = (idx, delta) => {
    const targetIdx = idx + delta;
    if (targetIdx < 0 || targetIdx >= fieldsConfig.length) return;
    setFieldsConfig((prev) => {
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(targetIdx, 0, item);
      return copy;
    });
  };

  const buildPayload = () => ({
    name: name.trim(),
    publicSlug: publicSlug.trim().toLowerCase(),
    heading: heading.trim() || null,
    description: description.trim() || null,
    submitButtonLabel: submitButtonLabel.trim() || 'Subscribe',
    successMessage: successMessage.trim() || 'Thank you for subscribing!',
    redirectUrl: redirectUrl.trim() || null,
    fieldsConfig,
    consentConfig,
    styleConfig,
    targetListId: targetListId || null,
    tagIds,
    includeCatchAll,
    doubleOptInEnabled,
  });

  const handleSave = async () => {
    if (!name.trim() || !publicSlug.trim()) {
      message.error('Form name and public slug are required.');
      return;
    }
    try {
      const payload = buildPayload();
      if (isNew) {
        const created = await createMutation.mutateAsync(payload);
        message.success('Draft form created.');
        router.replace(ROUTES.FORM_DETAIL(created.id));
      } else {
        await updateMutation.mutateAsync({
          formId,
          payload: { ...payload, expectedVersion: existing?.version },
        });
        message.success('Form saved.');
        setValidationResult(null);
      }
    } catch (err) {
      message.error(err?.response?.data?.message || err?.message || 'Could not save form.');
    }
  };

  const handleValidate = async () => {
    if (isNew) {
      message.info('Save the draft first before running server validation.');
      return;
    }
    try {
      const res = await validateMutation.mutateAsync(formId);
      setValidationResult(res);
      if (res.valid) message.success('Form passed validation!');
      else message.warning(`Found ${res.errors?.length || 0} validation error(s).`);
    } catch (err) {
      message.error(err?.response?.data?.message || err?.message || 'Validation failed.');
    }
  };

  const handlePublish = async () => {
    try {
      const res = await publishMutation.mutateAsync(formId);
      setValidationResult(res.validation || { valid: true, errors: [], warnings: [] });
      message.success('Form published!');
    } catch (err) {
      const d = err?.response?.data;
      if (d?.errors) setValidationResult({ valid: false, errors: d.errors, warnings: d.warnings || [] });
      message.error(d?.message || err?.message || 'Could not publish form.');
    }
  };

  const copyText = async (text, label) => {
    try {
      await navigator.clipboard.writeText(text);
      message.success(`${label} copied!`);
    } catch {
      message.info('Select and copy the snippet manually.');
    }
  };

  if (!isNew && detailQuery.isLoading) {
    return (
      <div style={{ padding: 80, textAlign: 'center' }}>
        <Spin size="large" />
      </div>
    );
  }

  if (!isNew && detailQuery.isError) {
    return (
      <Alert
        type="error"
        showIcon
        title="Unable to load signup form"
        description={detailQuery.error?.response?.data?.message || detailQuery.error?.message}
        action={<Button onClick={() => router.push(ROUTES.FORMS)}>Back to Forms</Button>}
      />
    );
  }

  const previewConfig = {
    heading,
    description,
    submitButtonLabel,
    fieldsConfig,
    consentConfig,
    styleConfig,
    doubleOptInEnabled,
  };

  return (
    <Space orientation="vertical" size={16} style={{ width: '100%' }}>
      <Row justify="space-between" align="middle" gutter={[12, 12]}>
        <Col>
          <Space align="center">
            <Button icon={<ArrowLeftOutlined />} onClick={() => router.push(ROUTES.FORMS)}>
              Back
            </Button>
            <Title level={4} style={{ margin: 0 }}>
              {isNew ? 'Create Signup Form' : name || 'Form Builder'}
            </Title>
            {!isNew ? <FormStatusTag status={status} /> : <Tag>Draft</Tag>}
          </Space>
        </Col>
        <Col>
          <Space wrap>
            {!isNew ? (
              <Button
                icon={<BarChartOutlined />}
                onClick={() => router.push(ROUTES.FORM_SUBMISSIONS(formId))}
              >
                Submissions ({existing?.submissionCount || 0})
              </Button>
            ) : null}
            {!isArchived ? (
              <Button
                icon={<SaveOutlined />}
                loading={createMutation.isPending || updateMutation.isPending}
                onClick={handleSave}
              >
                Save Draft
              </Button>
            ) : null}
            {!isNew ? (
              <Button
                icon={<CheckCircleOutlined />}
                loading={validateMutation.isPending}
                onClick={handleValidate}
              >
                Validate
              </Button>
            ) : null}
            {!isNew && (status === 'DRAFT' || status === 'PAUSED') ? (
              <Button
                type="primary"
                icon={<PlayCircleOutlined />}
                loading={publishMutation.isPending}
                onClick={handlePublish}
              >
                Publish
              </Button>
            ) : null}
            {!isNew && status === 'PUBLISHED' ? (
              <Button
                icon={<PauseCircleOutlined />}
                loading={pauseMutation.isPending}
                onClick={async () => {
                  await pauseMutation.mutateAsync(formId);
                  message.success('Form paused.');
                }}
              >
                Pause
              </Button>
            ) : null}
            {!isNew && status !== 'ARCHIVED' ? (
              <Popconfirm
                title="Archive this form?"
                onConfirm={async () => {
                  await archiveMutation.mutateAsync(formId);
                  message.success('Form archived.');
                }}
              >
                <Button icon={<InboxOutlined />}>Archive</Button>
              </Popconfirm>
            ) : null}
          </Space>
        </Col>
      </Row>

      {validationResult ? (
        <Alert
          type={validationResult.valid ? 'success' : 'error'}
          showIcon
          closable
          onClose={() => setValidationResult(null)}
          title={
            validationResult.valid
              ? 'Form Validation Passed'
              : `Validation Failed (${validationResult.errors?.length || 0} error(s))`
          }
          description={
            <Space orientation="vertical" size={4}>
              {(validationResult.errors || []).map((e, i) => (
                <Text key={i} type="danger">• {e.message}</Text>
              ))}
              {(validationResult.warnings || []).map((w, i) => (
                <Text key={`w-${i}`} type="warning">• Warning: {w.message}</Text>
              ))}
            </Space>
          }
        />
      ) : null}

      <Card>
        <Tabs
          items={[
            {
              key: 'editor',
              label: 'Form Builder',
              children: (
                <Row gutter={[20, 20]}>
                  <Col xs={24} lg={10}>
                    <Form layout="vertical" disabled={isArchived}>
                      <Card size="small" title="General Settings" style={{ marginBottom: 16 }}>
                        <Form.Item label="Form Name" required>
                          <Input value={name} onChange={(e) => handleNameChange(e.target.value)} placeholder="e.g., Blog Newsletter Signup" />
                        </Form.Item>
                        <Form.Item label="Public Slug" required extra={publicSlug ? `Hosted URL: /f/${publicSlug}` : ''}>
                          <Input
                            value={publicSlug}
                            onChange={(e) => {
                              setSlugTouched(true);
                              setPublicSlug(slugify(e.target.value));
                            }}
                            placeholder="blog-newsletter"
                          />
                        </Form.Item>
                        <Form.Item label="Heading">
                          <Input value={heading} onChange={(e) => setHeading(e.target.value)} />
                        </Form.Item>
                        <Form.Item label="Description">
                          <Input.TextArea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />
                        </Form.Item>
                        <Form.Item label="Submit Button Label">
                          <Input value={submitButtonLabel} onChange={(e) => setSubmitButtonLabel(e.target.value)} />
                        </Form.Item>
                        <Form.Item label="Success Message">
                          <Input.TextArea rows={2} value={successMessage} onChange={(e) => setSuccessMessage(e.target.value)} />
                        </Form.Item>
                        <Form.Item label="Optional Redirect URL (https:// or http://)">
                          <Input value={redirectUrl} onChange={(e) => setRedirectUrl(e.target.value)} placeholder="https://example.com/thank-you" />
                        </Form.Item>
                      </Card>

                      <Card size="small" title="Audience, Consent & Verification" style={{ marginBottom: 16 }}>
                        <Form.Item label="Target Contact List (Verification-Gated)">
                          <Select
                            allowClear
                            placeholder="Select a list"
                            value={targetListId}
                            onChange={(val) => setTargetListId(val || null)}
                            options={(resources.lists || []).map((l) => ({ value: l.id, label: l.name }))}
                          />
                        </Form.Item>
                        <Form.Item label="Auto-Apply Tags">
                          <Select
                            mode="multiple"
                            allowClear
                            placeholder="Select tags"
                            value={tagIds}
                            onChange={setTagIds}
                            options={(resources.tags || []).map((t) => ({ value: t.id, label: t.name }))}
                          />
                        </Form.Item>
                        <Form.Item label="Allow Catch-All Verified Addresses (with warning)">
                          <Switch checked={includeCatchAll} onChange={setIncludeCatchAll} />
                        </Form.Item>
                        <Form.Item label="Enable Consent Checkbox">
                          <Switch
                            checked={consentConfig.enabled}
                            onChange={(checked) => setConsentConfig((prev) => ({ ...prev, enabled: checked }))}
                          />
                        </Form.Item>
                        {consentConfig.enabled ? (
                          <>
                            <Form.Item label="Require Explicit Consent">
                              <Switch
                                checked={consentConfig.required}
                                onChange={(checked) => setConsentConfig((prev) => ({ ...prev, required: checked }))}
                              />
                            </Form.Item>
                            <Form.Item label="Consent Checkbox Text">
                              <Input.TextArea
                                rows={2}
                                value={consentConfig.checkboxText}
                                onChange={(e) => setConsentConfig((prev) => ({ ...prev, checkboxText: e.target.value }))}
                              />
                            </Form.Item>
                            <Form.Item label="Consent Version">
                              <Input
                                value={consentConfig.version}
                                onChange={(e) => setConsentConfig((prev) => ({ ...prev, version: e.target.value }))}
                              />
                            </Form.Item>
                          </>
                        ) : null}
                        <Form.Item
                          label="Double Opt-In Confirmation"
                          extra="Note: Confirmation emails remain pending while SMTP_ENABLED=false."
                        >
                          <Switch checked={doubleOptInEnabled} onChange={setDoubleOptInEnabled} />
                        </Form.Item>
                      </Card>

                      <Card size="small" title="Appearance">
                        <Row gutter={12}>
                          <Col span={12}>
                            <Form.Item label="Primary Color">
                              <Input
                                value={styleConfig.primaryColor}
                                onChange={(e) => setStyleConfig((prev) => ({ ...prev, primaryColor: e.target.value }))}
                                placeholder="#4F46E5"
                              />
                            </Form.Item>
                          </Col>
                          <Col span={12}>
                            <Form.Item label="Background Color">
                              <Input
                                value={styleConfig.backgroundColor}
                                onChange={(e) => setStyleConfig((prev) => ({ ...prev, backgroundColor: e.target.value }))}
                                placeholder="#FFFFFF"
                              />
                            </Form.Item>
                          </Col>
                          <Col span={12}>
                            <Form.Item label="Border Radius (px)">
                              <InputNumber
                                min={0}
                                max={32}
                                style={{ width: '100%' }}
                                value={styleConfig.borderRadius}
                                onChange={(val) => setStyleConfig((prev) => ({ ...prev, borderRadius: val ?? 12 }))}
                              />
                            </Form.Item>
                          </Col>
                          <Col span={12}>
                            <Form.Item label="Max Width (px)">
                              <InputNumber
                                min={320}
                                max={900}
                                style={{ width: '100%' }}
                                value={styleConfig.maxWidth}
                                onChange={(val) => setStyleConfig((prev) => ({ ...prev, maxWidth: val ?? 560 }))}
                              />
                            </Form.Item>
                          </Col>
                        </Row>
                      </Card>
                    </Form>
                  </Col>

                  <Col xs={24} lg={14}>
                    <Card
                      size="small"
                      title="Form Fields"
                      extra={
                        !isArchived ? (
                          <Space>
                            <Select
                              size="small"
                              style={{ width: 150 }}
                              value={newFieldType}
                              onChange={setNewFieldType}
                              options={Object.entries(FIELD_TYPE_LABELS).map(([value, label]) => ({
                                value,
                                label,
                              }))}
                            />
                            <Button size="small" type="primary" icon={<PlusOutlined />} onClick={addField}>
                              Add Field
                            </Button>
                          </Space>
                        ) : null
                      }
                    >
                      <Space orientation="vertical" size={12} style={{ width: '100%' }}>
                        {fieldsConfig.map((field, idx) => (
                          <Card
                            key={field.key}
                            size="small"
                            title={
                              <Space>
                                <Text strong>{field.label}</Text>
                                <Tag>{FIELD_TYPE_LABELS[field.type] || field.type}</Tag>
                                {field.required ? <Tag color="red">Required</Tag> : null}
                              </Space>
                            }
                            extra={
                              !isArchived ? (
                                <Space size={4}>
                                  <Button
                                    size="small"
                                    icon={<ArrowUpOutlined />}
                                    disabled={idx === 0}
                                    onClick={() => moveField(idx, -1)}
                                  />
                                  <Button
                                    size="small"
                                    icon={<ArrowDownOutlined />}
                                    disabled={idx === fieldsConfig.length - 1}
                                    onClick={() => moveField(idx, 1)}
                                  />
                                  <Button
                                    size="small"
                                    danger
                                    icon={<DeleteOutlined />}
                                    disabled={field.type === 'EMAIL'}
                                    onClick={() => removeField(idx)}
                                  />
                                </Space>
                              ) : null
                            }
                          >
                            <Row gutter={[12, 8]}>
                              <Col xs={24} md={12}>
                                <Text type="secondary" style={{ fontSize: 12 }}>Label</Text>
                                <Input
                                  size="small"
                                  disabled={isArchived}
                                  value={field.label}
                                  onChange={(e) => updateField(idx, { label: e.target.value })}
                                />
                              </Col>
                              <Col xs={24} md={12}>
                                <Text type="secondary" style={{ fontSize: 12 }}>Placeholder</Text>
                                <Input
                                  size="small"
                                  disabled={isArchived}
                                  value={field.placeholder || ''}
                                  onChange={(e) => updateField(idx, { placeholder: e.target.value })}
                                />
                              </Col>
                              <Col xs={12} md={8}>
                                <Text type="secondary" style={{ fontSize: 12 }}>Mapping Target</Text>
                                <Select
                                  size="small"
                                  style={{ width: '100%' }}
                                  disabled={isArchived || field.type === 'EMAIL'}
                                  value={field.mappingTarget || 'none'}
                                  onChange={(val) => updateField(idx, { mappingTarget: val, mappingKey: null })}
                                  options={[
                                    { value: 'none', label: 'Submission Only' },
                                    { value: 'contact', label: 'Contact Attribute' },
                                    { value: 'custom', label: 'Custom Field' },
                                  ]}
                                />
                              </Col>
                              <Col xs={12} md={10}>
                                <Text type="secondary" style={{ fontSize: 12 }}>Mapping Key</Text>
                                {field.mappingTarget === 'contact' ? (
                                  <Select
                                    size="small"
                                    style={{ width: '100%' }}
                                    disabled={isArchived || field.type === 'EMAIL'}
                                    value={field.mappingKey}
                                    onChange={(val) => updateField(idx, { mappingKey: val })}
                                    options={(metaQuery.data?.contactAttributes || []).map((a) => ({
                                      value: a,
                                      label: a,
                                    }))}
                                  />
                                ) : field.mappingTarget === 'custom' ? (
                                  <Select
                                    size="small"
                                    style={{ width: '100%' }}
                                    disabled={isArchived}
                                    value={field.mappingKey}
                                    onChange={(val) => updateField(idx, { mappingKey: val })}
                                    options={(resources.customFields || []).map((cf) => ({
                                      value: cf.key,
                                      label: `${cf.name} (${cf.key})`,
                                    }))}
                                  />
                                ) : (
                                  <Input size="small" disabled value="—" />
                                )}
                              </Col>
                              <Col xs={24} md={6}>
                                <Text type="secondary" style={{ fontSize: 12, display: 'block' }}>Required</Text>
                                <Switch
                                  size="small"
                                  disabled={isArchived || field.type === 'EMAIL'}
                                  checked={Boolean(field.required)}
                                  onChange={(checked) => updateField(idx, { required: checked })}
                                />
                              </Col>
                              {['DROPDOWN', 'RADIO'].includes(field.type) ? (
                                <Col span={24}>
                                  <Text type="secondary" style={{ fontSize: 12 }}>Options (comma-separated)</Text>
                                  <Input
                                    size="small"
                                    disabled={isArchived}
                                    value={(field.options || []).join(', ')}
                                    onChange={(e) =>
                                      updateField(idx, {
                                        options: e.target.value
                                          .split(',')
                                          .map((s) => s.trim())
                                          .filter(Boolean),
                                      })
                                    }
                                  />
                                </Col>
                              ) : null}
                            </Row>
                          </Card>
                        ))}
                      </Space>
                    </Card>
                  </Col>
                </Row>
              ),
            },
            {
              key: 'preview',
              label: 'Live Preview',
              children: (
                <div style={{ padding: '24px 12px', backgroundColor: '#F8FAFC', borderRadius: 12 }}>
                  <PublicFormRenderer formConfig={previewConfig} previewMode />
                </div>
              ),
            },
            ...(!isNew
              ? [
                  {
                    key: 'embed',
                    label: 'Share & Embed',
                    children: (
                      <Space orientation="vertical" size={16} style={{ width: '100%' }}>
                        {status !== 'PUBLISHED' ? (
                          <Alert
                            type="warning"
                            showIcon
                            title="Form Not Published Yet"
                            description="Publish this form before sharing the hosted link or embed snippet externally."
                          />
                        ) : null}
                        <Card size="small" title="Public Hosted Form URL">
                          <Space.Compact style={{ width: '100%' }}>
                            <Input readOnly value={existing?.hostedUrl || ''} />
                            <Button
                              icon={<CopyOutlined />}
                              onClick={() => copyText(existing?.hostedUrl || '', 'Hosted URL')}
                            >
                              Copy
                            </Button>
                          </Space.Compact>
                        </Card>
                        <Card size="small" title="Safe Sandboxed Iframe Embed Code">
                          <Input.TextArea readOnly rows={4} value={existing?.embedHtml || ''} />
                          <Divider style={{ margin: '12px 0' }} />
                          <Button
                            type="primary"
                            icon={<CopyOutlined />}
                            onClick={() => copyText(existing?.embedHtml || '', 'Embed snippet')}
                          >
                            Copy Embed Code
                          </Button>
                        </Card>
                      </Space>
                    ),
                  },
                ]
              : []),
          ]}
        />
      </Card>
    </Space>
  );
}
