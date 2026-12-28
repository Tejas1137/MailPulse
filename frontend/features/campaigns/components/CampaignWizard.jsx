'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Alert,
  App,
  Button,
  Card,
  Col,
  Descriptions,
  Divider,
  Empty,
  Flex,
  Form,
  Input,
  Modal,
  Radio,
  Row,
  Select,
  Skeleton,
  Space,
  Statistic,
  Steps,
  Switch,
  Table,
  Tag,
  Typography,
} from 'antd';
import {
  ArrowLeftOutlined,
  ArrowRightOutlined,
  CheckCircleOutlined,
  EyeOutlined,
  FileTextOutlined,
  SafetyCertificateOutlined,
  SaveOutlined,
} from '@ant-design/icons';
import PageHeader from '@/components/layout/PageHeader';
import { ROUTES } from '@/constants/routes';
import { useContactLists } from '@/hooks/useAudience';
import {
  useCampaignDetail,
  useCreateCampaign,
  usePreviewCampaignRecipients,
  useUpdateCampaign,
  useValidateCampaign,
} from '@/hooks/useCampaigns';
import { useSegments } from '@/hooks/useSegments';
import { useTemplateDetail, useTemplatesList } from '@/hooks/useTemplates';
import { useAuthStore } from '@/store/useAuthStore';
import { formatDateTime } from '@/utils/formatDate';
import { getUserFriendlyErrorMessage } from '@/utils/handleApiError';
import {
  CAMPAIGN_STATUS_META,
  ELIGIBILITY_BUCKET_LABELS,
  RECIPIENT_SOURCE_OPTIONS,
  extractCampaignPermissions,
} from '../constants/campaignConstants';
import CampaignSendingPanel from './CampaignSendingPanel';
import CampaignAnalyticsPanel from './CampaignAnalyticsPanel';
import CampaignExperimentsPanel from './CampaignExperimentsPanel';

function RecipientBreakdownCards({ summary }) {
  if (!summary) return null;
  const stats = [
    { title: 'Total Matching', value: summary.totalMatching ?? 0 },
    { title: 'Eligible Recipients', value: summary.eligibleCount ?? 0, color: '#389e0d' },
    { title: 'Valid Addresses', value: summary.validCount ?? 0, color: '#389e0d' },
    { title: 'Catch-All', value: summary.catchAllCount ?? 0, color: '#d48806' },
    { title: 'Invalid', value: summary.invalidCount ?? 0, color: '#cf1322' },
    { title: 'Unknown Verification', value: summary.unknownCount ?? 0 },
    { title: 'Risky Verification', value: summary.riskyCount ?? 0, color: '#d4380d' },
    { title: 'Missing / Expired', value: summary.missingOrExpiredCount ?? 0, color: '#d46b08' },
    { title: 'No Consent', value: summary.noConsentCount ?? 0, color: '#c41d7f' },
    { title: 'Unsubscribed', value: summary.unsubscribedCount ?? 0 },
    { title: 'Bounced', value: summary.bouncedCount ?? 0, color: '#cf1322' },
    { title: 'Complained', value: summary.complainedCount ?? 0, color: '#cf1322' },
    { title: 'Suppressed', value: summary.suppressedCount ?? 0, color: '#cf1322' },
  ];

  return (
    <Row gutter={[8, 8]}>
      {stats.map((item) => (
        <Col key={item.title} xs={12} sm={8} md={6} lg={4}>
          <Card size="small">
            <Statistic
              title={item.title}
              value={item.value}
              styles={{ content: { fontSize: 18, color: item.color } }}
            />
          </Card>
        </Col>
      ))}
    </Row>
  );
}

export default function CampaignWizard({ campaignId: initialCampaignId = null }) {
  const router = useRouter();
  const { notification } = App.useApp();
  const membership = useAuthStore((state) => state.membership);
  const perms = extractCampaignPermissions(membership);

  const [activeStep, setActiveStep] = useState(0);
  const [campaignId, setCampaignId] = useState(initialCampaignId);
  const [campaignVersion, setCampaignVersion] = useState(1);

  // Step 1 fields
  const [detailsForm] = Form.useForm();
  const [name, setName] = useState('');
  const [subject, setSubject] = useState('');
  const [previewText, setPreviewText] = useState('');
  const [fromName, setFromName] = useState('');
  const [fromEmail, setFromEmail] = useState('');
  const [replyToEmail, setReplyToEmail] = useState('');

  // Step 2 fields
  const [recipientSource, setRecipientSource] = useState('ALL_CONTACTS');
  const [listId, setListId] = useState(null);
  const [segmentId, setSegmentId] = useState(null);
  const [includeCatchAll, setIncludeCatchAll] = useState(true);
  const [bucketFilter, setBucketFilter] = useState('ALL');
  const [previewPage, setPreviewPage] = useState(1);
  const [previewResult, setPreviewResult] = useState(null);
  const [previewError, setPreviewError] = useState('');

  // Step 3 fields
  const [templateId, setTemplateId] = useState(null);
  const [templatePreviewOpen, setTemplatePreviewOpen] = useState(false);

  // Step 4 validation state
  const [validationResult, setValidationResult] = useState(null);
  const [actionError, setActionError] = useState('');

  const { data: loadedCampaign, isLoading: campaignLoading, isError: campaignLoadError, error: campaignError } =
    useCampaignDetail(campaignId, { enabled: Boolean(campaignId) });

  const { data: listsData } = useContactLists({ page: 1, limit: 100 });
  const { data: segmentsData } = useSegments({ page: 1, limit: 100 });
  const { data: templatesData } = useTemplatesList({ page: 1, limit: 100 });
  const { data: selectedTemplateDetail } = useTemplateDetail(templateId, {
    enabled: Boolean(templateId),
  });

  const createMutation = useCreateCampaign();
  const updateMutation = useUpdateCampaign();
  const previewMutation = usePreviewCampaignRecipients();
  const validateMutation = useValidateCampaign();

  useEffect(() => {
    if (!loadedCampaign) return;
    setCampaignVersion(loadedCampaign.version || 1);
    setName(loadedCampaign.name || '');
    setSubject(loadedCampaign.subject || '');
    setPreviewText(loadedCampaign.previewText || '');
    setFromName(loadedCampaign.fromName || '');
    setFromEmail(loadedCampaign.fromEmail || '');
    setReplyToEmail(loadedCampaign.replyToEmail || '');
    setRecipientSource(loadedCampaign.recipientSource || 'ALL_CONTACTS');
    setListId(loadedCampaign.recipientConfig?.listId || null);
    setSegmentId(loadedCampaign.recipientConfig?.segmentId || null);
    setIncludeCatchAll(
      typeof loadedCampaign.recipientConfig?.includeCatchAll === 'boolean'
        ? loadedCampaign.recipientConfig.includeCatchAll
        : true,
    );
    setTemplateId(loadedCampaign.templateId || null);
  }, [loadedCampaign]);

  const currentStatus = loadedCampaign?.status || 'DRAFT';
  const isLocked = !['DRAFT', 'READY'].includes(currentStatus);
  const canEdit = Boolean(
    (!initialCampaignId && perms.canCreateCampaigns) ||
      (initialCampaignId && perms.canUpdateCampaigns && !isLocked),
  );

  const selectedTemplate = useMemo(() => {
    if (selectedTemplateDetail && selectedTemplateDetail.id === templateId) {
      return selectedTemplateDetail;
    }
    return (templatesData?.items || []).find((t) => t.id === templateId) || null;
  }, [selectedTemplateDetail, templatesData, templateId]);

  const buildPayload = useCallback(() => {
    return {
      name: name.trim(),
      subject: subject.trim() || null,
      previewText: previewText.trim() || null,
      fromName: fromName.trim() || null,
      fromEmail: fromEmail.trim().toLowerCase() || null,
      replyToEmail: replyToEmail.trim().toLowerCase() || null,
      recipientSource,
      recipientConfig: {
        listId: recipientSource === 'CONTACT_LIST' ? listId : null,
        segmentId: recipientSource === 'SEGMENT' ? segmentId : null,
        includeCatchAll: Boolean(includeCatchAll),
      },
      templateId: templateId || null,
    };
  }, [name, subject, previewText, fromName, fromEmail, replyToEmail, recipientSource, listId, segmentId, includeCatchAll, templateId]);

  const ensureSavedDraft = useCallback(async () => {
    if (!name.trim()) {
      setActionError('Enter a campaign name before saving.');
      return null;
    }
    setActionError('');
    const payload = buildPayload();

    if (!campaignId) {
      const created = await createMutation.mutateAsync(payload);
      setCampaignId(created.id);
      setCampaignVersion(created.version || 1);
      return created;
    }
    const updated = await updateMutation.mutateAsync({
      campaignId,
      payload: {
        ...payload,
        expectedVersion: campaignVersion,
      },
    });
    setCampaignVersion(updated.version || campaignVersion + 1);
    return updated;
  }, [buildPayload, campaignId, campaignVersion, createMutation, name, updateMutation]);

  const handleSaveDraft = async ({ redirectAfter = false } = {}) => {
    try {
      const saved = await ensureSavedDraft();
      if (!saved) return;
      notification.success({
        title: 'Campaign draft saved',
        description: `"${saved.name}" saved as ${saved.status}.`,
        placement: 'topRight',
      });
      if (!initialCampaignId && saved.id && redirectAfter) {
        router.push(ROUTES.CAMPAIGN_DETAIL(saved.id));
      }
    } catch (err) {
      setActionError(getUserFriendlyErrorMessage(err, 'Could not save campaign draft.'));
    }
  };

  const handleRunRecipientPreview = useCallback(
    async (pageOverride = 1, bucketOverride = bucketFilter) => {
      setPreviewError('');
      try {
        const saved = campaignId ? { id: campaignId } : await ensureSavedDraft();
        if (!saved?.id) return;

        const data = await previewMutation.mutateAsync({
          campaignId: saved.id,
          payload: {
            recipientSource,
            recipientConfig: {
              listId: recipientSource === 'CONTACT_LIST' ? listId : null,
              segmentId: recipientSource === 'SEGMENT' ? segmentId : null,
              includeCatchAll: Boolean(includeCatchAll),
            },
            page: pageOverride,
            limit: 15,
            bucket: bucketOverride,
          },
        });
        setPreviewResult(data);
        setPreviewPage(pageOverride);
      } catch (err) {
        setPreviewError(
          getUserFriendlyErrorMessage(err, 'Could not preview campaign recipients.'),
        );
      }
    },
    [bucketFilter, campaignId, ensureSavedDraft, includeCatchAll, listId, previewMutation, recipientSource, segmentId],
  );

  const handleValidate = async (markReady = false) => {
    setActionError('');
    try {
      const saved = await ensureSavedDraft();
      if (!saved?.id) return;

      const result = await validateMutation.mutateAsync({
        campaignId: saved.id,
        markReady,
        expectedVersion: saved.version,
      });
      setValidationResult(result);
      if (result?.campaign?.version) {
        setCampaignVersion(result.campaign.version);
      }

      if (markReady && result?.ready) {
        notification.success({
          title: 'Campaign marked READY',
          description: `Validated with ${result.recipientSummary?.eligibleCount ?? 0} eligible recipient(s). No emails were sent (Phase 10A foundation).`,
          placement: 'topRight',
        });
      } else if (markReady && !result?.ready) {
        notification.warning({
          title: 'Campaign is not ready yet',
          description: 'Resolve the validation errors listed below.',
          placement: 'topRight',
        });
      }
    } catch (err) {
      setActionError(getUserFriendlyErrorMessage(err, 'Could not validate campaign.'));
    }
  };

  if (initialCampaignId && campaignLoading) {
    return (
      <Card>
        <Skeleton active paragraph={{ rows: 10 }} />
      </Card>
    );
  }

  if (initialCampaignId && campaignLoadError) {
    return (
      <Flex vertical gap="middle">
        <Alert
          type="error"
          showIcon
          title="Could not load campaign"
          description={getUserFriendlyErrorMessage(campaignError)}
        />
        <Button icon={<ArrowLeftOutlined />} onClick={() => router.push(ROUTES.CAMPAIGNS)}>
          Back to Campaigns
        </Button>
      </Flex>
    );
  }

  const recipientColumns = [
    { title: 'Email', dataIndex: 'email', key: 'email', ellipsis: true },
    {
      title: 'Name',
      key: 'name',
      render: (_, r) => [r.firstName, r.lastName].filter(Boolean).join(' ') || '—',
    },
    {
      title: 'Eligibility',
      dataIndex: 'eligibilityBucket',
      key: 'eligibilityBucket',
      width: 190,
      render: (bucket) => {
        const meta = ELIGIBILITY_BUCKET_LABELS[bucket] || { label: bucket, color: 'default' };
        return <Tag color={meta.color}>{meta.label}</Tag>;
      },
    },
    { title: 'Consent', dataIndex: 'consentStatus', key: 'consentStatus', width: 110 },
    {
      title: 'Verification',
      dataIndex: 'verificationStatus',
      key: 'verificationStatus',
      width: 130,
      render: (v) => v || 'UNVERIFIED',
    },
  ];

  const isSaving = createMutation.isPending || updateMutation.isPending;
  const statusMeta = CAMPAIGN_STATUS_META[currentStatus] || { label: currentStatus, color: 'default' };

  return (
    <Flex vertical gap="large">
      <PageHeader
        title={
          <Space wrap>
            <span>{initialCampaignId ? loadedCampaign?.name || 'Edit Campaign' : 'Create Campaign'}</span>
            <Tag color={statusMeta.color}>{statusMeta.label}</Tag>
          </Space>
        }
        subtitle="Configure campaign details, verified audience selection, template design, and readiness validation."
        extra={
          <Space wrap>
            <Button icon={<ArrowLeftOutlined />} onClick={() => router.push(ROUTES.CAMPAIGNS)}>
              Back
            </Button>
            {canEdit ? (
              <Button
                icon={<SaveOutlined />}
                loading={isSaving}
                onClick={() => handleSaveDraft({ redirectAfter: !initialCampaignId })}
              >
                Save Draft
              </Button>
            ) : null}
          </Space>
        }
      />

      {isLocked ? (
        <Alert
          type="warning"
          showIcon
          title={`Campaign status is ${currentStatus}`}
          description="Structural fields are locked once scheduling or sending begins."
        />
      ) : null}

      {actionError ? <Alert type="error" showIcon title={actionError} /> : null}

      <Card>
        <Steps
          current={activeStep}
          onChange={setActiveStep}
          items={[
            { title: 'Campaign Details' },
            { title: 'Audience' },
            { title: 'Email Design' },
            { title: 'Review & Validate' },
          ]}
        />
      </Card>

      {activeStep === 0 ? (
        <Card title="Step 1 — Campaign Details">
          <Form form={detailsForm} layout="vertical">
            <Row gutter={[16, 0]}>
              <Col xs={24} md={12}>
                <Form.Item label="Campaign Name *" required>
                  <Input
                    disabled={!canEdit}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. January Product Newsletter"
                    maxLength={150}
                  />
                </Form.Item>
              </Col>
              <Col xs={24} md={12}>
                <Form.Item label="Email Subject">
                  <Input
                    disabled={!canEdit}
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    placeholder="e.g. Introducing our new audience tools"
                    maxLength={255}
                  />
                </Form.Item>
              </Col>
              <Col xs={24}>
                <Form.Item label="Preview Text">
                  <Input
                    disabled={!canEdit}
                    value={previewText}
                    onChange={(e) => setPreviewText(e.target.value)}
                    placeholder="Short summary shown next to the subject line in inboxes"
                    maxLength={255}
                  />
                </Form.Item>
              </Col>
              <Col xs={24} md={8}>
                <Form.Item label="Sender Name">
                  <Input
                    disabled={!canEdit}
                    value={fromName}
                    onChange={(e) => setFromName(e.target.value)}
                    placeholder="e.g. MailPulse Team"
                    maxLength={120}
                  />
                </Form.Item>
              </Col>
              <Col xs={24} md={8}>
                <Form.Item label="Sender Email">
                  <Input
                    disabled={!canEdit}
                    value={fromEmail}
                    onChange={(e) => setFromEmail(e.target.value)}
                    placeholder="e.g. hello@yourdomain.com"
                    maxLength={255}
                  />
                </Form.Item>
              </Col>
              <Col xs={24} md={8}>
                <Form.Item label="Reply-To Email">
                  <Input
                    disabled={!canEdit}
                    value={replyToEmail}
                    onChange={(e) => setReplyToEmail(e.target.value)}
                    placeholder="e.g. support@yourdomain.com"
                    maxLength={255}
                  />
                </Form.Item>
              </Col>
            </Row>
          </Form>
        </Card>
      ) : null}

      {activeStep === 1 ? (
        <Card title="Step 2 — Audience & Recipient Preview">
          <Flex vertical gap="large">
            <Radio.Group
              disabled={!canEdit}
              value={recipientSource}
              onChange={(e) => {
                setRecipientSource(e.target.value);
                setPreviewResult(null);
              }}
            >
              <Flex vertical gap="small">
                {RECIPIENT_SOURCE_OPTIONS.map((opt) => (
                  <Radio key={opt.value} value={opt.value}>
                    <Typography.Text strong>{opt.label}</Typography.Text>{' '}
                    <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                      — {opt.description}
                    </Typography.Text>
                  </Radio>
                ))}
              </Flex>
            </Radio.Group>

            {recipientSource === 'CONTACT_LIST' ? (
              <div style={{ maxWidth: 420 }}>
                <Typography.Text strong style={{ display: 'block', marginBottom: 4 }}>
                  Contact List
                </Typography.Text>
                <Select
                  showSearch
                  optionFilterProp="label"
                  disabled={!canEdit}
                  placeholder="Select a contact list"
                  value={listId || undefined}
                  onChange={setListId}
                  style={{ width: '100%' }}
                  options={(listsData?.items || []).map((l) => ({
                    label: `${l.name} (${l.contactCount ?? 0} contacts)`,
                    value: l.id,
                  }))}
                />
              </div>
            ) : null}

            {recipientSource === 'SEGMENT' ? (
              <div style={{ maxWidth: 420 }}>
                <Typography.Text strong style={{ display: 'block', marginBottom: 4 }}>
                  Saved Audience Segment
                </Typography.Text>
                <Select
                  showSearch
                  optionFilterProp="label"
                  disabled={!canEdit}
                  placeholder="Select a saved segment"
                  value={segmentId || undefined}
                  onChange={setSegmentId}
                  style={{ width: '100%' }}
                  options={(segmentsData?.items || []).map((s) => ({
                    label: `${s.name} (${s.cachedEligibleCount ?? 0} eligible / ${s.cachedCount ?? 0} total)`,
                    value: s.id,
                  }))}
                />
              </div>
            ) : null}

            <Space wrap align="center">
              <Switch
                disabled={!canEdit}
                checked={includeCatchAll}
                onChange={(checked) => {
                  setIncludeCatchAll(checked);
                  setPreviewResult(null);
                }}
              />
              <Typography.Text>
                Include catch-all domains (higher bounce risk, counted separately)
              </Typography.Text>
              <Button
                type="primary"
                icon={<EyeOutlined />}
                loading={previewMutation.isPending || isSaving}
                onClick={() => handleRunRecipientPreview(1, bucketFilter)}
              >
                Preview Recipients
              </Button>
            </Space>

            {previewError ? <Alert type="error" showIcon title={previewError} /> : null}

            {previewResult?.summary ? (
              <Flex vertical gap="middle">
                <RecipientBreakdownCards summary={previewResult.summary} />

                {previewResult.summary.warnings?.length > 0 ? (
                  <Alert
                    type="warning"
                    showIcon
                    title="Catch-all addresses included"
                    description={previewResult.summary.warnings[0].message}
                  />
                ) : null}

                <Flex justify="space-between" wrap="wrap" gap="small" align="center">
                  <Select
                    value={bucketFilter}
                    style={{ width: 200 }}
                    onChange={(nextBucket) => {
                      setBucketFilter(nextBucket);
                      handleRunRecipientPreview(1, nextBucket);
                    }}
                    options={[
                      { label: 'All matching contacts', value: 'ALL' },
                      { label: 'Eligible only', value: 'ELIGIBLE' },
                      { label: 'Strictly VALID only', value: 'VALID' },
                      { label: 'Catch-All only', value: 'CATCH_ALL' },
                      { label: 'Excluded only', value: 'EXCLUDED' },
                    ]}
                  />
                </Flex>

                <Table
                  rowKey="id"
                  size="small"
                  loading={previewMutation.isPending}
                  columns={recipientColumns}
                  dataSource={previewResult.items || []}
                  scroll={{ x: 760 }}
                  pagination={{
                    current: previewResult.pagination?.page || previewPage,
                    pageSize: previewResult.pagination?.limit || 15,
                    total: previewResult.pagination?.total || 0,
                    onChange: (p) => handleRunRecipientPreview(p, bucketFilter),
                  }}
                  locale={{ emptyText: <Empty description="No matching contacts found." /> }}
                />
              </Flex>
            ) : (
              <Alert
                type="info"
                showIcon
                title="Click Preview Recipients to compute exact eligibility counts"
                description="All counts are calculated directly in MySQL with zero double-counting across exclusion categories."
              />
            )}
          </Flex>
        </Card>
      ) : null}

      {activeStep === 2 ? (
        <Card title="Step 3 — Email Design">
          <Flex vertical gap="large">
            <div style={{ maxWidth: 520 }}>
              <Typography.Text strong style={{ display: 'block', marginBottom: 4 }}>
                Select an Existing Email Template
              </Typography.Text>
              <Select
                showSearch
                allowClear
                optionFilterProp="label"
                disabled={!canEdit}
                placeholder="Choose an email template..."
                value={templateId || undefined}
                onChange={(v) => setTemplateId(v || null)}
                style={{ width: '100%' }}
                options={(templatesData?.items || []).map((t) => ({
                  label: `${t.name} [${t.status}]`,
                  value: t.id,
                }))}
              />
            </div>

            {selectedTemplate ? (
              <Card
                size="small"
                title={
                  <Space>
                    <FileTextOutlined />
                    <span>{selectedTemplate.name}</span>
                    <Tag>{selectedTemplate.status}</Tag>
                  </Space>
                }
                extra={
                  <Space wrap>
                    <Button
                      icon={<EyeOutlined />}
                      onClick={() => setTemplatePreviewOpen(true)}
                      disabled={!selectedTemplateDetail?.compiledHtml}
                    >
                      Preview Email
                    </Button>
                    <Link href={ROUTES.TEMPLATE_EDITOR(selectedTemplate.id)} target="_blank">
                      <Button>Open in Template Editor</Button>
                    </Link>
                  </Space>
                }
              >
                <Descriptions bordered column={1} size="small">
                  <Descriptions.Item label="Subject">{selectedTemplate.subject || '—'}</Descriptions.Item>
                  <Descriptions.Item label="Preview Text">{selectedTemplate.previewText || '—'}</Descriptions.Item>
                  <Descriptions.Item label="Status">{selectedTemplate.status}</Descriptions.Item>
                  <Descriptions.Item label="Last Updated">
                    {formatDateTime(selectedTemplate.updatedAt)}
                  </Descriptions.Item>
                </Descriptions>
              </Card>
            ) : (
              <Empty description="No template selected yet.">
                <Link href={ROUTES.TEMPLATES_NEW}>
                  <Button>Create a New Template</Button>
                </Link>
              </Empty>
            )}
          </Flex>
        </Card>
      ) : null}

      {activeStep === 3 ? (
        <Card title="Step 4 — Review & Readiness Validation">
          <Flex vertical gap="large">
            <Descriptions bordered column={2} size="small">
              <Descriptions.Item label="Campaign Name">{name || '—'}</Descriptions.Item>
              <Descriptions.Item label="Status">
                <Tag color={statusMeta.color}>{statusMeta.label}</Tag>
              </Descriptions.Item>
              <Descriptions.Item label="Subject">{subject || '—'}</Descriptions.Item>
              <Descriptions.Item label="Preview Text">{previewText || '—'}</Descriptions.Item>
              <Descriptions.Item label="Sender">
                {fromName || fromEmail ? `${fromName || ''} <${fromEmail || ''}>` : '—'}
              </Descriptions.Item>
              <Descriptions.Item label="Reply-To">{replyToEmail || '—'}</Descriptions.Item>
              <Descriptions.Item label="Audience Source">{recipientSource}</Descriptions.Item>
              <Descriptions.Item label="Include Catch-All">
                {includeCatchAll ? 'Yes (with warning)' : 'No (VALID only)'}
              </Descriptions.Item>
              <Descriptions.Item label="Template">{selectedTemplate?.name || '—'}</Descriptions.Item>
              <Descriptions.Item label="Template Status">
                {selectedTemplate?.status || '—'}
              </Descriptions.Item>
            </Descriptions>

            <Space wrap>
              <Button
                icon={<SafetyCertificateOutlined />}
                loading={validateMutation.isPending || isSaving}
                onClick={() => handleValidate(false)}
              >
                Run Validation
              </Button>
              {canEdit && currentStatus === 'DRAFT' ? (
                <Button
                  type="primary"
                  icon={<CheckCircleOutlined />}
                  loading={validateMutation.isPending || isSaving}
                  onClick={() => handleValidate(true)}
                >
                  Validate & Mark READY
                </Button>
              ) : null}
            </Space>

            {validationResult ? (
              <Flex vertical gap="middle">
                {validationResult.ready ? (
                  <Alert
                    type="success"
                    showIcon
                    title="Campaign passed all readiness checks"
                    description="Actual email delivery is not executed in Phase 10A. This campaign is ready for the Phase 10B sending engine."
                  />
                ) : (
                  <Alert
                    type="error"
                    showIcon
                    title={`Campaign has ${validationResult.errors?.length || 0} validation error(s)`}
                    description={
                      <ul style={{ margin: 0, paddingLeft: 18 }}>
                        {(validationResult.errors || []).map((err, idx) => (
                          <li key={idx}>
                            <strong>{err.field}:</strong> {err.message}
                          </li>
                        ))}
                      </ul>
                    }
                  />
                )}

                {validationResult.warnings?.length > 0 ? (
                  <Alert
                    type="warning"
                    showIcon
                    title="Catch-all recipient warning"
                    description={validationResult.warnings[0].message}
                  />
                ) : null}

                <RecipientBreakdownCards summary={validationResult.recipientSummary} />
              </Flex>
            ) : null}
          </Flex>
        </Card>
      ) : null}

      <Divider style={{ margin: '4px 0' }} />

      <Flex justify="space-between" wrap="wrap" gap="small">
        <Button
          disabled={activeStep === 0}
          icon={<ArrowLeftOutlined />}
          onClick={() => setActiveStep((s) => Math.max(0, s - 1))}
        >
          Previous Step
        </Button>
        <Space>
          {activeStep < 3 ? (
            <Button
              type="primary"
              onClick={() => setActiveStep((s) => Math.min(3, s + 1))}
            >
              Next Step <ArrowRightOutlined />
            </Button>
          ) : null}
        </Space>
      </Flex>

      {campaignId ? (
        <>
          <CampaignSendingPanel
            campaignId={campaignId}
            campaignVersion={campaignVersion}
          />
          <CampaignAnalyticsPanel campaignId={campaignId} />
          <CampaignExperimentsPanel campaignId={campaignId} />
        </>
      ) : null}

      <Modal
        open={templatePreviewOpen}
        title={selectedTemplate ? `Email Preview — ${selectedTemplate.name}` : 'Email Preview'}
        footer={null}
        width={760}
        onCancel={() => setTemplatePreviewOpen(false)}
        destroyOnHidden
      >
        {selectedTemplateDetail?.compiledHtml ? (
          <iframe
            title="Campaign Template Preview"
            sandbox=""
            srcDoc={selectedTemplateDetail.compiledHtml}
            style={{
              width: '100%',
              height: 520,
              border: '1px solid #d9d9d9',
              borderRadius: 6,
              backgroundColor: '#ffffff',
            }}
          />
        ) : (
          <Empty description="No compiled HTML available for this template." />
        )}
      </Modal>
    </Flex>
  );
}
