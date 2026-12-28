'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Alert,
  Button,
  Card,
  Col,
  Empty,
  Input,
  Popconfirm,
  Row,
  Select,
  Space,
  Statistic,
  Table,
  Tabs,
  Tag,
  Tooltip,
  Typography,
  message,
} from 'antd';
import {
  CheckCircleOutlined,
  CloseCircleOutlined,
  EditOutlined,
  EyeOutlined,
  PauseCircleOutlined,
  PlayCircleOutlined,
  PlusOutlined,
  ReloadOutlined,
  SearchOutlined,
  StopOutlined,
  ThunderboltOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import { ROUTES } from '@/constants/routes';
import {
  useAutomationExecutions,
  useAutomations,
  useAutomationSummary,
  useCancelAutomation,
  usePauseAutomation,
  usePublishAutomation,
  useResumeAutomation,
  useRetryAutomationExecution,
} from '@/hooks/useAutomations';
import {
  ExecutionStatusTag,
  TRIGGER_LABELS,
  WorkflowStatusTag,
} from './AutomationStatusTag';
import ExecutionDetailDrawer from './ExecutionDetailDrawer';

const { Title, Text } = Typography;

export default function AutomationsDashboard() {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState('workflows');

  const [wfFilters, setWfFilters] = useState({ page: 1, limit: 10, search: '', status: undefined, triggerType: undefined });
  const [execFilters, setExecFilters] = useState({ page: 1, limit: 10, search: '', status: undefined });
  const [selectedExecutionId, setSelectedExecutionId] = useState(null);

  const summaryQuery = useAutomationSummary();
  const workflowsQuery = useAutomations({
    page: wfFilters.page,
    limit: wfFilters.limit,
    ...(wfFilters.search ? { search: wfFilters.search } : {}),
    ...(wfFilters.status ? { status: wfFilters.status } : {}),
    ...(wfFilters.triggerType ? { triggerType: wfFilters.triggerType } : {}),
  });
  const executionsQuery = useAutomationExecutions(
    null,
    {
      page: execFilters.page,
      limit: execFilters.limit,
      ...(execFilters.search ? { search: execFilters.search } : {}),
      ...(execFilters.status ? { status: execFilters.status } : {}),
    },
    { enabled: activeTab === 'executions' },
  );

  const publishMutation = usePublishAutomation();
  const pauseMutation = usePauseAutomation();
  const resumeMutation = useResumeAutomation();
  const cancelMutation = useCancelAutomation();
  const retryMutation = useRetryAutomationExecution();

  const summary = summaryQuery.data || { workflows: {}, executions: {} };

  const handleLifecycle = async (fn, id, successText) => {
    try {
      await fn(id);
      message.success(successText);
    } catch (err) {
      message.error(err?.response?.data?.message || err?.message || 'Action failed.');
    }
  };

  const workflowColumns = [
    {
      title: 'Workflow',
      dataIndex: 'name',
      key: 'name',
      render: (name, record) => (
        <Space orientation="vertical" size={0}>
          <Button
            type="link"
            style={{ padding: 0, fontWeight: 600 }}
            onClick={() => router.push(ROUTES.AUTOMATION_DETAIL(record.id))}
          >
            {name}
          </Button>
          {record.description ? (
            <Text type="secondary" style={{ fontSize: 12 }}>
              {record.description}
            </Text>
          ) : null}
        </Space>
      ),
    },
    {
      title: 'Status',
      dataIndex: 'status',
      key: 'status',
      width: 120,
      render: (status) => <WorkflowStatusTag status={status} />,
    },
    {
      title: 'Trigger',
      dataIndex: 'triggerType',
      key: 'triggerType',
      width: 190,
      render: (type) => <Tag icon={<ThunderboltOutlined />}>{TRIGGER_LABELS[type] || type}</Tag>,
    },
    {
      title: 'Steps',
      dataIndex: 'nodeCount',
      key: 'nodeCount',
      width: 80,
      align: 'center',
    },
    {
      title: 'Runs',
      dataIndex: 'executionCount',
      key: 'executionCount',
      width: 80,
      align: 'center',
    },
    {
      title: 'Version',
      dataIndex: 'version',
      key: 'version',
      width: 80,
      align: 'center',
      render: (v) => <Text type="secondary">v{v}</Text>,
    },
    {
      title: 'Updated',
      dataIndex: 'updatedAt',
      key: 'updatedAt',
      width: 150,
      render: (dt) => dayjs(dt).format('YYYY-MM-DD HH:mm'),
    },
    {
      title: 'Actions',
      key: 'actions',
      width: 220,
      render: (_, record) => (
        <Space size={4}>
          <Tooltip title="Open Workflow Builder">
            <Button
              size="small"
              icon={<EditOutlined />}
              onClick={() => router.push(ROUTES.AUTOMATION_DETAIL(record.id))}
            >
              Builder
            </Button>
          </Tooltip>
          {record.status === 'DRAFT' || record.status === 'READY' ? (
            <Tooltip title="Validate & Publish">
              <Button
                size="small"
                type="primary"
                icon={<PlayCircleOutlined />}
                loading={publishMutation.isPending}
                onClick={() =>
                  handleLifecycle(publishMutation.mutateAsync, record.id, 'Workflow published and active.')
                }
              />
            </Tooltip>
          ) : null}
          {record.status === 'ACTIVE' ? (
            <Tooltip title="Pause Workflow">
              <Button
                size="small"
                icon={<PauseCircleOutlined />}
                loading={pauseMutation.isPending}
                onClick={() =>
                  handleLifecycle(pauseMutation.mutateAsync, record.id, 'Workflow paused.')
                }
              />
            </Tooltip>
          ) : null}
          {record.status === 'PAUSED' ? (
            <Tooltip title="Resume Workflow">
              <Button
                size="small"
                type="primary"
                icon={<PlayCircleOutlined />}
                loading={resumeMutation.isPending}
                onClick={() =>
                  handleLifecycle(resumeMutation.mutateAsync, record.id, 'Workflow resumed.')
                }
              />
            </Tooltip>
          ) : null}
          {record.status !== 'CANCELLED' ? (
            <Popconfirm
              title="Cancel this automation?"
              description="Open executions will be cancelled. This cannot be undone."
              okText="Cancel Workflow"
              okButtonProps={{ danger: true }}
              onConfirm={() =>
                handleLifecycle(cancelMutation.mutateAsync, record.id, 'Workflow cancelled.')
              }
            >
              <Tooltip title="Cancel Workflow">
                <Button size="small" danger icon={<StopOutlined />} />
              </Tooltip>
            </Popconfirm>
          ) : null}
        </Space>
      ),
    },
  ];

  const executionColumns = [
    {
      title: 'Contact',
      key: 'contact',
      render: (_, r) => (
        <Space orientation="vertical" size={0}>
          <Text strong>{r.contact?.email || '—'}</Text>
          <Text type="secondary" style={{ fontSize: 12 }}>
            {[r.contact?.firstName, r.contact?.lastName].filter(Boolean).join(' ') || '—'}
          </Text>
        </Space>
      ),
    },
    {
      title: 'Workflow',
      key: 'workflow',
      render: (_, r) => r.workflow?.name || '—',
    },
    {
      title: 'Status',
      dataIndex: 'status',
      key: 'status',
      width: 120,
      render: (status) => <ExecutionStatusTag status={status} />,
    },
    {
      title: 'Current Node',
      dataIndex: 'currentNodeKey',
      key: 'currentNodeKey',
      width: 140,
      render: (k) => (k ? <Text code>{k}</Text> : '—'),
    },
    {
      title: 'Steps',
      dataIndex: 'stepCount',
      key: 'stepCount',
      width: 80,
      align: 'center',
    },
    {
      title: 'Failure Reason',
      dataIndex: 'errorMessage',
      key: 'errorMessage',
      ellipsis: true,
      render: (msg) => (msg ? <Text type="danger">{msg}</Text> : '—'),
    },
    {
      title: 'Started',
      dataIndex: 'createdAt',
      key: 'createdAt',
      width: 150,
      render: (dt) => dayjs(dt).format('YYYY-MM-DD HH:mm'),
    },
    {
      title: 'Actions',
      key: 'actions',
      width: 150,
      render: (_, r) => (
        <Space size={4}>
          <Button
            size="small"
            icon={<EyeOutlined />}
            onClick={() => setSelectedExecutionId(r.id)}
          >
            Inspect
          </Button>
          {r.status === 'FAILED' ? (
            <Tooltip title="Safe Retry">
              <Button
                size="small"
                icon={<ReloadOutlined />}
                loading={retryMutation.isPending}
                onClick={() =>
                  handleLifecycle(
                    retryMutation.mutateAsync,
                    r.id,
                    'Execution queued for safe retry.',
                  )
                }
              />
            </Tooltip>
          ) : null}
        </Space>
      ),
    },
  ];

  return (
    <Space orientation="vertical" size={20} style={{ width: '100%' }}>
      <Row justify="space-between" align="middle" gutter={[16, 16]}>
        <Col>
          <Title level={3} style={{ margin: 0 }}>
            Marketing Automations &amp; Journeys
          </Title>
          <Text type="secondary">
            Build event-driven customer workflows with consent, verification, and suppression safeguards.
          </Text>
        </Col>
        <Col>
          <Space>
            <Button
              icon={<ReloadOutlined />}
              onClick={() => {
                summaryQuery.refetch();
                workflowsQuery.refetch();
                if (activeTab === 'executions') executionsQuery.refetch();
              }}
            >
              Refresh
            </Button>
            <Button
              type="primary"
              icon={<PlusOutlined />}
              onClick={() => router.push(ROUTES.AUTOMATIONS_CREATE)}
            >
              Create Automation
            </Button>
          </Space>
        </Col>
      </Row>

      <Alert
        type="info"
        showIcon
        title="Safe Sending Mode Active (SMTP Disabled)"
        description="Automated email steps validate marketing consent, suppression status, and fresh email verification, then record an explicit non-sending result while SMTP_ENABLED=false. No emails are sent."
      />

      <Row gutter={[16, 16]}>
        <Col xs={12} md={4}>
          <Card size="small">
            <Statistic title="Total Workflows" value={summary.workflows?.total || 0} />
          </Card>
        </Col>
        <Col xs={12} md={4}>
          <Card size="small">
            <Statistic
              title="Active Workflows"
              value={summary.workflows?.active || 0}
              styles={{ content: { color: '#16A34A' } }}
            />
          </Card>
        </Col>
        <Col xs={12} md={4}>
          <Card size="small">
            <Statistic
              title="Paused Workflows"
              value={summary.workflows?.paused || 0}
              styles={{ content: { color: '#D97706' } }}
            />
          </Card>
        </Col>
        <Col xs={12} md={4}>
          <Card size="small">
            <Statistic
              title="Running / Waiting"
              value={(summary.executions?.running || 0) + (summary.executions?.waiting || 0)}
              styles={{ content: { color: '#4F46E5' } }}
            />
          </Card>
        </Col>
        <Col xs={12} md={4}>
          <Card size="small">
            <Statistic
              title="Completed Runs"
              value={summary.executions?.completed || 0}
              prefix={<CheckCircleOutlined />}
              styles={{ content: { color: '#16A34A' } }}
            />
          </Card>
        </Col>
        <Col xs={12} md={4}>
          <Card size="small">
            <Statistic
              title="Failed Runs"
              value={summary.executions?.failed || 0}
              prefix={<CloseCircleOutlined />}
              styles={{ content: { color: '#DC2626' } }}
            />
          </Card>
        </Col>
      </Row>

      <Card>
        <Tabs
          activeKey={activeTab}
          onChange={setActiveTab}
          items={[
            {
              key: 'workflows',
              label: `Workflows (${workflowsQuery.data?.pagination?.total ?? 0})`,
              children: (
                <Space orientation="vertical" size={16} style={{ width: '100%' }}>
                  <Row gutter={[12, 12]}>
                    <Col xs={24} md={10}>
                      <Input
                        allowClear
                        prefix={<SearchOutlined />}
                        placeholder="Search workflow name..."
                        value={wfFilters.search}
                        onChange={(e) =>
                          setWfFilters((prev) => ({ ...prev, search: e.target.value, page: 1 }))
                        }
                      />
                    </Col>
                    <Col xs={12} md={7}>
                      <Select
                        allowClear
                        style={{ width: '100%' }}
                        placeholder="Filter by status"
                        value={wfFilters.status}
                        onChange={(val) =>
                          setWfFilters((prev) => ({ ...prev, status: val, page: 1 }))
                        }
                        options={[
                          { value: 'DRAFT', label: 'Draft' },
                          { value: 'ACTIVE', label: 'Active' },
                          { value: 'PAUSED', label: 'Paused' },
                          { value: 'CANCELLED', label: 'Cancelled' },
                        ]}
                      />
                    </Col>
                    <Col xs={12} md={7}>
                      <Select
                        allowClear
                        style={{ width: '100%' }}
                        placeholder="Filter by trigger"
                        value={wfFilters.triggerType}
                        onChange={(val) =>
                          setWfFilters((prev) => ({ ...prev, triggerType: val, page: 1 }))
                        }
                        options={Object.entries(TRIGGER_LABELS).map(([value, label]) => ({
                          value,
                          label,
                        }))}
                      />
                    </Col>
                  </Row>

                  <Table
                    rowKey="id"
                    loading={workflowsQuery.isLoading}
                    columns={workflowColumns}
                    dataSource={workflowsQuery.data?.items || []}
                    scroll={{ x: 960 }}
                    locale={{
                      emptyText: (
                        <Empty description="No automation workflows yet.">
                          <Button
                            type="primary"
                            icon={<PlusOutlined />}
                            onClick={() => router.push(ROUTES.AUTOMATIONS_CREATE)}
                          >
                            Create Your First Automation
                          </Button>
                        </Empty>
                      ),
                    }}
                    pagination={{
                      current: workflowsQuery.data?.pagination?.page || 1,
                      pageSize: workflowsQuery.data?.pagination?.limit || 10,
                      total: workflowsQuery.data?.pagination?.total || 0,
                      showSizeChanger: false,
                      onChange: (page) => setWfFilters((prev) => ({ ...prev, page })),
                    }}
                  />
                </Space>
              ),
            },
            {
              key: 'executions',
              label: `Execution History (${summary.executions?.total ?? 0})`,
              children: (
                <Space orientation="vertical" size={16} style={{ width: '100%' }}>
                  <Row gutter={[12, 12]}>
                    <Col xs={24} md={12}>
                      <Input
                        allowClear
                        prefix={<SearchOutlined />}
                        placeholder="Search contact email or name..."
                        value={execFilters.search}
                        onChange={(e) =>
                          setExecFilters((prev) => ({ ...prev, search: e.target.value, page: 1 }))
                        }
                      />
                    </Col>
                    <Col xs={24} md={6}>
                      <Select
                        allowClear
                        style={{ width: '100%' }}
                        placeholder="Filter by status"
                        value={execFilters.status}
                        onChange={(val) =>
                          setExecFilters((prev) => ({ ...prev, status: val, page: 1 }))
                        }
                        options={[
                          { value: 'PENDING', label: 'Pending' },
                          { value: 'RUNNING', label: 'Running' },
                          { value: 'WAITING', label: 'Waiting' },
                          { value: 'COMPLETED', label: 'Completed' },
                          { value: 'FAILED', label: 'Failed' },
                          { value: 'PAUSED', label: 'Paused' },
                          { value: 'CANCELLED', label: 'Cancelled' },
                        ]}
                      />
                    </Col>
                  </Row>

                  <Table
                    rowKey="id"
                    loading={executionsQuery.isLoading}
                    columns={executionColumns}
                    dataSource={executionsQuery.data?.items || []}
                    scroll={{ x: 960 }}
                    locale={{ emptyText: <Empty description="No executions recorded yet." /> }}
                    pagination={{
                      current: executionsQuery.data?.pagination?.page || 1,
                      pageSize: executionsQuery.data?.pagination?.limit || 10,
                      total: executionsQuery.data?.pagination?.total || 0,
                      showSizeChanger: false,
                      onChange: (page) => setExecFilters((prev) => ({ ...prev, page })),
                    }}
                  />
                </Space>
              ),
            },
          ]}
        />
      </Card>

      <ExecutionDetailDrawer
        executionId={selectedExecutionId}
        open={Boolean(selectedExecutionId)}
        onClose={() => setSelectedExecutionId(null)}
      />
    </Space>
  );
}
