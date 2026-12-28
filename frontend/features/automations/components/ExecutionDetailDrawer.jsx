'use client';

import {
  Alert,
  Button,
  Descriptions,
  Divider,
  Drawer,
  Empty,
  Space,
  Spin,
  Tag,
  Timeline,
  Typography,
  message,
} from 'antd';
import {
  CheckCircleOutlined,
  ClockCircleOutlined,
  CloseCircleOutlined,
  ExclamationCircleOutlined,
  ReloadOutlined,
  SyncOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import {
  useAutomationExecutionDetail,
  useRetryAutomationExecution,
} from '@/hooks/useAutomations';
import {
  ExecutionStatusTag,
  StepStatusTag,
  SUBTYPE_LABELS,
} from './AutomationStatusTag';

const { Text } = Typography;

function stepIcon(status) {
  switch (status) {
    case 'COMPLETED':
      return <CheckCircleOutlined style={{ color: '#16A34A' }} />;
    case 'FAILED':
      return <CloseCircleOutlined style={{ color: '#DC2626' }} />;
    case 'SKIPPED':
      return <ExclamationCircleOutlined style={{ color: '#D97706' }} />;
    case 'RUNNING':
      return <SyncOutlined spin style={{ color: '#4F46E5' }} />;
    default:
      return <ClockCircleOutlined style={{ color: '#64748B' }} />;
  }
}

export default function ExecutionDetailDrawer({ executionId, open, onClose }) {
  const { data, isLoading, isError, error, refetch } = useAutomationExecutionDetail(executionId, {
    enabled: Boolean(open && executionId),
  });
  const retryMutation = useRetryAutomationExecution();

  const handleRetry = async () => {
    try {
      await retryMutation.mutateAsync(executionId);
      message.success('Execution queued for safe retry.');
      refetch();
    } catch (err) {
      message.error(err?.response?.data?.message || err?.message || 'Could not retry execution.');
    }
  };

  const steps = Array.isArray(data?.steps) ? data.steps : [];

  return (
    <Drawer
      title="Execution Details & Step Timeline"
      open={open}
      onClose={onClose}
      size={620}
      extra={
        data?.status === 'FAILED' ? (
          <Button
            type="primary"
            icon={<ReloadOutlined />}
            loading={retryMutation.isPending}
            onClick={handleRetry}
          >
            Retry Step
          </Button>
        ) : null
      }
    >
      {isLoading ? (
        <div style={{ padding: 48, textAlign: 'center' }}>
          <Spin />
        </div>
      ) : isError ? (
        <Alert
          type="error"
          showIcon
          title="Could not load execution details"
          description={error?.response?.data?.message || error?.message}
        />
      ) : !data ? (
        <Empty description="No execution selected" />
      ) : (
        <Space orientation="vertical" size={16} style={{ width: '100%' }}>
          {data.errorMessage ? (
            <Alert
              type="error"
              showIcon
              title={`Failure: ${data.errorCode || 'EXECUTION_ERROR'}`}
              description={data.errorMessage}
            />
          ) : null}

          <Descriptions bordered size="small" column={2}>
            <Descriptions.Item label="Status">
              <ExecutionStatusTag status={data.status} />
            </Descriptions.Item>
            <Descriptions.Item label="Workflow">
              {data.workflow?.name || '—'}
            </Descriptions.Item>
            <Descriptions.Item label="Contact" span={2}>
              <Space orientation="vertical" size={0}>
                <Text strong>{data.contact?.email || '—'}</Text>
                <Text type="secondary" style={{ fontSize: 12 }}>
                  {[data.contact?.firstName, data.contact?.lastName].filter(Boolean).join(' ') || 'No name'}
                  {' · '}Consent: {data.contact?.consentStatus || 'UNKNOWN'}
                  {' · '}Verification: {data.contact?.verificationStatus || 'UNVERIFIED'}
                </Text>
              </Space>
            </Descriptions.Item>
            <Descriptions.Item label="Current Node">
              <Text code>{data.currentNodeKey || '—'}</Text>
            </Descriptions.Item>
            <Descriptions.Item label="Steps Executed">{data.stepCount ?? 0}</Descriptions.Item>
            <Descriptions.Item label="Started">
              {data.startedAt ? dayjs(data.startedAt).format('YYYY-MM-DD HH:mm:ss') : '—'}
            </Descriptions.Item>
            <Descriptions.Item label="Completed">
              {data.completedAt ? dayjs(data.completedAt).format('YYYY-MM-DD HH:mm:ss') : '—'}
            </Descriptions.Item>
            {data.scheduledFor ? (
              <Descriptions.Item label="Next Scheduled Run" span={2}>
                {dayjs(data.scheduledFor).format('YYYY-MM-DD HH:mm:ss')}
              </Descriptions.Item>
            ) : null}
          </Descriptions>

          <Divider titlePlacement="left" style={{ margin: '8px 0' }}>
            Step Timeline
          </Divider>

          {steps.length === 0 ? (
            <Empty description="No steps recorded yet." />
          ) : (
            <Timeline
              items={steps.map((step) => {
                const out = step.outputSummary || {};
                const warnings = Array.isArray(out.warnings) ? out.warnings : [];
                return {
                  key: step.id,
                  icon: stepIcon(step.status),
                  content: (
                    <Space orientation="vertical" size={4} style={{ width: '100%' }}>
                      <Space wrap size={6}>
                        <Text strong>{step.inputSummary?.nodeLabel || step.nodeKey}</Text>
                        <Tag>{SUBTYPE_LABELS[step.subType] || step.subType}</Tag>
                        <StepStatusTag status={step.status} />
                      </Space>
                      <Text type="secondary" style={{ fontSize: 12 }}>
                        Node: <Text code>{step.nodeKey}</Text> · Attempts: {step.attemptCount}
                        {step.completedAt
                          ? ` · ${dayjs(step.completedAt).format('YYYY-MM-DD HH:mm:ss')}`
                          : ''}
                      </Text>
                      {out.outcome ? (
                        <Text style={{ fontSize: 12 }}>
                          Outcome: <Tag color={out.outcome === 'SMTP_DISABLED_NOT_SENT' ? 'gold' : 'blue'}>{out.outcome}</Tag>
                        </Text>
                      ) : null}
                      {out.message ? (
                        <Text type="secondary" style={{ fontSize: 12 }}>
                          {out.message}
                        </Text>
                      ) : null}
                      {warnings.length > 0 ? (
                        <Alert
                          type="warning"
                          showIcon
                          title="Verification Warning"
                          description={warnings.join(' ')}
                        />
                      ) : null}
                      {step.errorMessage ? (
                        <Text type="danger" style={{ fontSize: 12 }}>
                          Error: {step.errorMessage}
                        </Text>
                      ) : null}
                    </Space>
                  ),
                };
              })}
            />
          )}
        </Space>
      )}
    </Drawer>
  );
}
