'use client';

import { useState } from 'react';
import {
  Alert,
  App,
  Button,
  Card,
  Col,
  Divider,
  Empty,
  Flex,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Row,
  Select,
  Space,
  Switch,
  Table,
  Tag,
  Typography,
} from 'antd';
import {
  CheckCircleOutlined,
  DeleteOutlined,
  ExperimentOutlined,
  PlusOutlined,
  ReloadOutlined,
  TrophyOutlined,
} from '@ant-design/icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  cancelExperiment,
  completeExperiment,
  createCampaignExperiment,
  getCampaignOptimizations,
  getExperimentResults,
  listCampaignExperiments,
  selectExperimentWinner,
  startExperiment,
  validateExperiment,
} from '@/services/api/campaignService';
import { useTemplatesList } from '@/hooks/useTemplates';
import { useAuthStore } from '@/store/useAuthStore';
import { getUserFriendlyErrorMessage } from '@/utils/handleApiError';

const STATUS_COLORS = {
  DRAFT: 'default',
  READY: 'blue',
  RUNNING: 'processing',
  COMPLETED: 'success',
  CANCELLED: 'volcano',
};

const TEST_TYPE_OPTIONS = [
  { label: 'Subject Line', value: 'SUBJECT_LINE' },
  { label: 'Sender Name', value: 'SENDER_NAME' },
  { label: 'Email Content / Template', value: 'EMAIL_TEMPLATE' },
];

const METRIC_OPTIONS = [
  { label: 'Unique Tracked Click Rate', value: 'UNIQUE_CLICK_RATE' },
  { label: 'Tracked Open Rate', value: 'TRACKED_OPEN_RATE' },
  { label: 'Delivery Rate', value: 'DELIVERY_RATE' },
];

function fmtRate(val) {
  return val === null || val === undefined ? 'Not enough data' : `${val}%`;
}

export default function CampaignExperimentsPanel({ campaignId }) {
  const { notification } = App.useApp();
  const queryClient = useQueryClient();
  const membership = useAuthStore((state) => state.membership);
  const perms = membership?.role?.permissions?.campaigns || {};

  const [createOpen, setCreateOpen] = useState(false);
  const [expName, setExpName] = useState('');
  const [testType, setTestType] = useState('SUBJECT_LINE');
  const [winningMetric, setWinningMetric] = useState('UNIQUE_CLICK_RATE');
  const [minSampleSize, setMinSampleSize] = useState(50);
  const [minObservationHours, setMinObservationHours] = useState(24);
  const [includeCatchAll, setIncludeCatchAll] = useState(true);
  const [variants, setVariants] = useState([
    { name: 'Control A', trafficPercent: 50, subject: '', senderName: '', templateId: null, isControl: true },
    { name: 'Variant B', trafficPercent: 50, subject: '', senderName: '', templateId: null, isControl: false },
  ]);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  const [activeResultsId, setActiveResultsId] = useState(null);
  const [validationOut, setValidationOut] = useState(null);

  const { data: templatesData } = useTemplatesList({ page: 1, limit: 100 });
  const { data: experiments = [], refetch: refetchExperiments, isFetching } = useQuery({
    queryKey: ['campaigns', 'experiments', campaignId],
    queryFn: () => listCampaignExperiments(campaignId),
    enabled: Boolean(campaignId),
  });
  const { data: optimizations, refetch: refetchOpt } = useQuery({
    queryKey: ['campaigns', 'optimizations', campaignId],
    queryFn: () => getCampaignOptimizations(campaignId),
    enabled: Boolean(campaignId),
  });
  const { data: resultsData, refetch: refetchResults } = useQuery({
    queryKey: ['experiments', 'results', activeResultsId],
    queryFn: () => getExperimentResults(activeResultsId),
    enabled: Boolean(activeResultsId),
  });

  const trafficTotal = variants.reduce((sum, v) => sum + Number(v.trafficPercent || 0), 0);

  const handleAddVariant = () => {
    if (variants.length >= 5) return;
    const label = String.fromCharCode(65 + variants.length);
    setVariants((prev) => [
      ...prev,
      { name: `Variant ${label}`, trafficPercent: 0, subject: '', senderName: '', templateId: null, isControl: false },
    ]);
  };

  const handleVariantChange = (idx, field, value) => {
    setVariants((prev) => prev.map((v, i) => (i === idx ? { ...v, [field]: value } : v)));
  };

  const handleCreate = async () => {
    setFormError('');
    if (!expName.trim()) {
      setFormError('Enter an experiment name.');
      return;
    }
    if (trafficTotal !== 100) {
      setFormError(`Traffic distribution must equal 100% (currently ${trafficTotal}%).`);
      return;
    }
    setSubmitting(true);
    try {
      await createCampaignExperiment(campaignId, {
        name: expName.trim(),
        testType,
        winningMetric,
        selectionMode: 'MANUAL',
        minSampleSize,
        minObservationHours,
        includeCatchAll,
        variants: variants.map((v) => ({
          name: v.name.trim(),
          trafficPercent: Number(v.trafficPercent || 0),
          subject: v.subject?.trim() || null,
          senderName: v.senderName?.trim() || null,
          templateId: v.templateId || null,
          isControl: Boolean(v.isControl),
        })),
      });
      notification.success({ title: 'A/B experiment created', placement: 'topRight' });
      setCreateOpen(false);
      setExpName('');
      refetchExperiments();
    } catch (err) {
      setFormError(getUserFriendlyErrorMessage(err, 'Could not create experiment.'));
    } finally {
      setSubmitting(false);
    }
  };

  const runAction = async (fn, successMsg) => {
    try {
      await fn();
      notification.success({ title: successMsg, placement: 'topRight' });
      refetchExperiments();
      if (activeResultsId) refetchResults();
      queryClient.invalidateQueries({ queryKey: ['campaigns', 'optimizations', campaignId] });
    } catch (err) {
      notification.error({
        title: 'Action failed',
        description: getUserFriendlyErrorMessage(err),
        placement: 'topRight',
      });
    }
  };

  const resultColumns = [
    {
      title: 'Variant',
      dataIndex: 'name',
      key: 'name',
      render: (name, r) => (
        <Space>
          <Typography.Text strong>{name}</Typography.Text>
          {r.isControl ? <Tag>Control</Tag> : null}
          {resultsData?.experiment?.winningVariantId === r.id ? (
            <Tag color="gold" icon={<TrophyOutlined />}>Winner</Tag>
          ) : null}
        </Space>
      ),
    },
    { title: 'Split', dataIndex: 'trafficPercent', key: 'trafficPercent', width: 70, render: (v) => `${v}%` },
    { title: 'Assigned', dataIndex: 'assignedCount', key: 'assignedCount', width: 85 },
    { title: 'Sent', dataIndex: 'sent', key: 'sent', width: 65 },
    { title: 'Delivered', dataIndex: 'delivered', key: 'delivered', width: 85 },
    { title: 'Deliv. Rate', key: 'deliveryRate', width: 120, render: (_, r) => fmtRate(r.deliveryRate) },
    { title: 'Tracked Open %', key: 'trackedOpenRate', width: 135, render: (_, r) => fmtRate(r.trackedOpenRate) },
    { title: 'Unique Click %', key: 'uniqueClickRate', width: 135, render: (_, r) => fmtRate(r.uniqueClickRate) },
    ...(perms.manage
      ? [
          {
            title: 'Select',
            key: 'select',
            width: 110,
            render: (_, r) => (
              <Popconfirm
                title={`Select "${r.name}" as winner?`}
                description="Manual winner selection is audited and completes the experiment."
                onConfirm={() =>
                  runAction(
                    () => selectExperimentWinner(activeResultsId, { mode: 'MANUAL', variantId: r.id }),
                    `Winner selected: ${r.name}`,
                  )
                }
              >
                <Button size="small">Pick Winner</Button>
              </Popconfirm>
            ),
          },
        ]
      : []),
  ];

  return (
    <Flex vertical gap="large">
      <Card
        title={
          <Space>
            <ExperimentOutlined />
            <span>A/B Testing & Experiments</span>
          </Space>
        }
        extra={
          <Space wrap>
            <Button
              size="small"
              icon={<ReloadOutlined />}
              loading={isFetching}
              onClick={() => {
                refetchExperiments();
                refetchOpt();
              }}
            >
              Refresh
            </Button>
            {perms.create ? (
              <Button
                type="primary"
                size="small"
                icon={<PlusOutlined />}
                onClick={() => {
                  setFormError('');
                  setCreateOpen(true);
                }}
              >
                New Experiment
              </Button>
            ) : null}
          </Space>
        }
      >
        <Flex vertical gap="middle">
          <Alert
            type="info"
            showIcon
            title="Non-Sending Experiment Mode (SMTP_ENABLED=false)"
            description="Starting an experiment deterministically assigns eligible recipients to variants in MySQL without sending emails or marking recipients SENT. Winner selection never guesses from zero or insufficient data."
          />

          {validationOut ? (
            <Alert
              type={validationOut.ready ? 'success' : 'error'}
              showIcon
              closable
              onClose={() => setValidationOut(null)}
              title={validationOut.ready ? 'Experiment Validated' : 'Experiment Validation Issues'}
              description={
                validationOut.ready
                  ? `Eligible recipients: ${validationOut.eligibleTotal} (${validationOut.catchAllCount} catch-all). Preview split: ${(validationOut.distributionPreview || []).map((d) => `${d.name}: ${d.assignedPreview}`).join(' | ')}`
                  : (validationOut.errors || []).join(' ')
              }
            />
          ) : null}

          {experiments.length === 0 ? (
            <Empty description="No A/B experiments configured for this campaign yet." />
          ) : (
            <Table
              rowKey="id"
              size="small"
              dataSource={experiments}
              pagination={false}
              columns={[
                { title: 'Experiment', dataIndex: 'name', key: 'name' },
                { title: 'Test Type', dataIndex: 'testType', key: 'testType', width: 145 },
                {
                  title: 'Status',
                  dataIndex: 'status',
                  key: 'status',
                  width: 110,
                  render: (s) => <Tag color={STATUS_COLORS[s] || 'default'}>{s}</Tag>,
                },
                {
                  title: 'Variants',
                  key: 'variants',
                  render: (_, r) => (
                    <Space size={4} wrap>
                      {(r.variants || []).map((v) => (
                        <Tag key={v.id}>{v.name}: {v.trafficPercent}%</Tag>
                      ))}
                    </Space>
                  ),
                },
                {
                  title: 'Actions',
                  key: 'actions',
                  width: 300,
                  render: (_, r) => (
                    <Space size={4} wrap>
                      <Button size="small" onClick={() => setActiveResultsId(r.id)}>
                        Results
                      </Button>
                      {['DRAFT', 'READY'].includes(r.status) ? (
                        <Button
                          size="small"
                          onClick={async () => {
                            try {
                              const out = await validateExperiment(r.id, { markReady: true });
                              setValidationOut(out);
                              refetchExperiments();
                            } catch (err) {
                              notification.error({ title: getUserFriendlyErrorMessage(err), placement: 'topRight' });
                            }
                          }}
                        >
                          Validate
                        </Button>
                      ) : null}
                      {perms.manage && ['DRAFT', 'READY'].includes(r.status) ? (
                        <Popconfirm
                          title="Start experiment (non-sending mode)?"
                          description="Deterministically assigns eligible recipients to variants without sending emails."
                          onConfirm={() =>
                            runAction(() => startExperiment(r.id), 'Experiment started (non-sending mode)')
                          }
                        >
                          <Button size="small" type="primary">Start</Button>
                        </Popconfirm>
                      ) : null}
                      {perms.manage && r.status === 'RUNNING' ? (
                        <Button
                          size="small"
                          onClick={() => runAction(() => completeExperiment(r.id), 'Experiment completed')}
                        >
                          Complete
                        </Button>
                      ) : null}
                      {perms.manage && !['COMPLETED', 'CANCELLED'].includes(r.status) ? (
                        <Popconfirm
                          title="Cancel experiment?"
                          onConfirm={() => runAction(() => cancelExperiment(r.id), 'Experiment cancelled')}
                        >
                          <Button size="small" danger>Cancel</Button>
                        </Popconfirm>
                      ) : null}
                    </Space>
                  ),
                },
              ]}
            />
          )}

          {activeResultsId && resultsData ? (
            <Card
              size="small"
              type="inner"
              title={`Results — ${resultsData.experiment?.name}`}
              extra={
                <Space>
                  {perms.manage && resultsData.winnerEvaluation?.canSelect ? (
                    <Button
                      size="small"
                      type="primary"
                      icon={<CheckCircleOutlined />}
                      onClick={() =>
                        runAction(
                          () => selectExperimentWinner(activeResultsId, { mode: 'RULE_BASED' }),
                          'Rule-based winner selected',
                        )
                      }
                    >
                      Apply Rule-Based Winner
                    </Button>
                  ) : null}
                  <Button size="small" onClick={() => setActiveResultsId(null)}>Close</Button>
                </Space>
              }
            >
              <Flex vertical gap="small">
                <Alert
                  type={resultsData.winnerEvaluation?.canSelect ? 'success' : 'warning'}
                  showIcon
                  title={resultsData.winnerEvaluation?.canSelect ? 'Winner Ready' : 'Not enough data'}
                  description={resultsData.winnerEvaluation?.message}
                />
                <Table
                  rowKey="id"
                  size="small"
                  columns={resultColumns}
                  dataSource={resultsData.variants || []}
                  pagination={false}
                  scroll={{ x: 820 }}
                />
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                  Tracked opens do not confirm human activity. Automated security scanners may affect tracked clicks.
                </Typography.Text>
              </Flex>
            </Card>
          ) : null}
        </Flex>
      </Card>

      <Card title="Campaign Optimization Recommendations">
        {!optimizations?.sufficientData ? (
          <Alert
            type="info"
            showIcon
            title="Not enough data"
            description={optimizations?.message || 'Recommendations appear once sufficient real campaign delivery events exist.'}
          />
        ) : (optimizations.items || []).length === 0 ? (
          <Alert type="success" showIcon title={optimizations.message} />
        ) : (
          <Flex vertical gap="small">
            {optimizations.items.map((item) => (
              <Alert
                key={item.key}
                type={item.severity === 'high' ? 'error' : item.severity === 'medium' ? 'warning' : 'info'}
                showIcon
                title={`${item.category} — Observation: ${item.observation}`}
                description={`Recommendation: ${item.recommendation}`}
              />
            ))}
          </Flex>
        )}
      </Card>

      <Modal
        open={createOpen}
        title="Create A/B Test Experiment"
        width={760}
        onCancel={() => setCreateOpen(false)}
        onOk={handleCreate}
        okText="Create Experiment"
        confirmLoading={submitting}
        destroyOnHidden
      >
        <Flex vertical gap="middle">
          {formError ? <Alert type="error" showIcon title={formError} /> : null}
          <Row gutter={[12, 12]}>
            <Col xs={24} md={12}>
              <Typography.Text strong>Experiment Name *</Typography.Text>
              <Input
                value={expName}
                onChange={(e) => setExpName(e.target.value)}
                placeholder="e.g. Subject Line Curiosity Test"
              />
            </Col>
            <Col xs={24} md={12}>
              <Typography.Text strong>Test Type</Typography.Text>
              <Select
                value={testType}
                onChange={setTestType}
                style={{ width: '100%' }}
                options={TEST_TYPE_OPTIONS}
              />
            </Col>
            <Col xs={24} md={8}>
              <Typography.Text strong>Winning Metric</Typography.Text>
              <Select
                value={winningMetric}
                onChange={setWinningMetric}
                style={{ width: '100%' }}
                options={METRIC_OPTIONS}
              />
            </Col>
            <Col xs={12} md={8}>
              <Typography.Text strong>Min Sample / Variant</Typography.Text>
              <InputNumber
                min={10}
                max={100000}
                value={minSampleSize}
                onChange={(v) => setMinSampleSize(v || 50)}
                style={{ width: '100%' }}
              />
            </Col>
            <Col xs={12} md={8}>
              <Typography.Text strong>Min Observation (hrs)</Typography.Text>
              <InputNumber
                min={1}
                max={720}
                value={minObservationHours}
                onChange={(v) => setMinObservationHours(v || 24)}
                style={{ width: '100%' }}
              />
            </Col>
          </Row>

          <Space>
            <Switch checked={includeCatchAll} onChange={setIncludeCatchAll} />
            <Typography.Text>Include catch-all addresses in allocation</Typography.Text>
          </Space>

          <Divider style={{ margin: '4px 0' }} />

          <Flex justify="space-between" align="center">
            <Typography.Text strong>
              Variants (Total Split: <Tag color={trafficTotal === 100 ? 'success' : 'error'}>{trafficTotal}%</Tag>)
            </Typography.Text>
            <Button size="small" icon={<PlusOutlined />} disabled={variants.length >= 5} onClick={handleAddVariant}>
              Add Variant
            </Button>
          </Flex>

          {variants.map((v, idx) => (
            <Card key={idx} size="small">
              <Row gutter={[8, 8]} align="middle">
                <Col xs={24} md={6}>
                  <Input
                    value={v.name}
                    onChange={(e) => handleVariantChange(idx, 'name', e.target.value)}
                    placeholder="Variant name"
                  />
                </Col>
                <Col xs={12} md={4}>
                  <InputNumber
                    min={1}
                    max={99}
                    value={v.trafficPercent}
                    onChange={(val) => handleVariantChange(idx, 'trafficPercent', val || 0)}
                    addonAfter="%"
                    style={{ width: '100%' }}
                  />
                </Col>
                <Col xs={24} md={12}>
                  {testType === 'SUBJECT_LINE' ? (
                    <Input
                      value={v.subject}
                      onChange={(e) => handleVariantChange(idx, 'subject', e.target.value)}
                      placeholder="Variant subject line"
                    />
                  ) : testType === 'SENDER_NAME' ? (
                    <Input
                      value={v.senderName}
                      onChange={(e) => handleVariantChange(idx, 'senderName', e.target.value)}
                      placeholder="Variant sender name"
                    />
                  ) : (
                    <Select
                      showSearch
                      placeholder="Select template"
                      value={v.templateId || undefined}
                      onChange={(val) => handleVariantChange(idx, 'templateId', val)}
                      style={{ width: '100%' }}
                      options={(templatesData?.items || []).map((t) => ({
                        label: `${t.name} [${t.status}]`,
                        value: t.id,
                      }))}
                    />
                  )}
                </Col>
                <Col xs={12} md={2} style={{ textAlign: 'right' }}>
                  <Button
                    size="small"
                    type="text"
                    danger
                    disabled={variants.length <= 2}
                    icon={<DeleteOutlined />}
                    onClick={() => setVariants((prev) => prev.filter((_, i) => i !== idx))}
                  />
                </Col>
              </Row>
            </Card>
          ))}
        </Flex>
      </Modal>
    </Flex>
  );
}
