'use client';

import { Alert, Button, Card, Col, Descriptions, Flex, Row, Space, Table, Tag, Typography } from 'antd';
import { ReloadOutlined } from '@ant-design/icons';
import { useAdminCampaignQueues, useAdminSmtpStatus } from '@/hooks/useCampaigns';
import { useAuthStore } from '@/store/useAuthStore';
import { getUserFriendlyErrorMessage } from '@/utils/handleApiError';

export default function SendingMonitorCard() {
  const membership = useAuthStore((state) => state.membership);
  const slug = String(membership?.role?.slug || '').toLowerCase();
  const isAdmin = slug === 'owner' || slug === 'admin' || Boolean(membership?.role?.permissions?.organization?.updateSettings);

  const { data: smtp, isFetching: smtpLoading, isError: smtpErr, error: smtpError, refetch: refetchSmtp } =
    useAdminSmtpStatus({ enabled: isAdmin });
  const { data: queueData, isFetching: queuesLoading, isError: queuesErr, error: queuesError, refetch: refetchQueues } =
    useAdminCampaignQueues({ enabled: isAdmin });

  if (!isAdmin) return null;

  const queueColumns = [
    { title: 'Queue', dataIndex: 'name', key: 'name' },
    { title: 'Waiting', key: 'waiting', width: 90, render: (_, r) => r.counts?.waiting ?? 0 },
    { title: 'Active', key: 'active', width: 80, render: (_, r) => r.counts?.active ?? 0 },
    { title: 'Delayed', key: 'delayed', width: 85, render: (_, r) => r.counts?.delayed ?? 0 },
    { title: 'Completed', key: 'completed', width: 100, render: (_, r) => r.counts?.completed ?? 0 },
    {
      title: 'Failed',
      key: 'failed',
      width: 80,
      render: (_, r) => <Tag color={(r.counts?.failed ?? 0) > 0 ? 'error' : 'default'}>{r.counts?.failed ?? 0}</Tag>,
    },
  ];

  return (
    <Card
      title="Email Sending & Queue Monitoring (Admin)"
      extra={
        <Button
          size="small"
          icon={<ReloadOutlined />}
          loading={smtpLoading || queuesLoading}
          onClick={() => {
            refetchSmtp();
            refetchQueues();
          }}
        >
          Refresh
        </Button>
      }
    >
      <Flex vertical gap="middle">
        {smtpErr ? (
          <Alert type="error" showIcon title="SMTP status unavailable" description={getUserFriendlyErrorMessage(smtpError)} />
        ) : smtp ? (
          <Descriptions bordered column={2} size="small">
            <Descriptions.Item label="Status">
              <Tag color={smtp.connected ? 'success' : smtp.enabled ? 'error' : 'warning'}>
                {smtp.code || (smtp.connected ? 'READY' : 'OFFLINE')}
              </Tag>
            </Descriptions.Item>
            <Descriptions.Item label="Sending Enabled">
              {smtp.enabled ? 'Yes' : 'No (SMTP_ENABLED=false)'}
            </Descriptions.Item>
            <Descriptions.Item label="Host">{smtp.host || 'Not configured'}</Descriptions.Item>
            <Descriptions.Item label="Port / TLS">
              {smtp.port ? `${smtp.port} (${smtp.secure ? 'TLS' : 'STARTTLS'})` : '—'}
            </Descriptions.Item>
          </Descriptions>
        ) : null}

        {queuesErr ? (
          <Alert type="error" showIcon title="Queue status unavailable" description={getUserFriendlyErrorMessage(queuesError)} />
        ) : (
          <Row gutter={[12, 12]}>
            <Col span={24}>
              <Typography.Text strong style={{ display: 'block', marginBottom: 8 }}>
                Campaign Queues
              </Typography.Text>
              <Table
                rowKey="name"
                size="small"
                columns={queueColumns}
                dataSource={queueData?.queues || []}
                pagination={false}
              />
            </Col>
          </Row>
        )}
      </Flex>
    </Card>
  );
}
