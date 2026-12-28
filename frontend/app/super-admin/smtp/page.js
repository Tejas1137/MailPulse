'use client';

import { Alert, Button, Card, Descriptions, Space, Table, Tag, Typography } from 'antd';
import { ReloadOutlined } from '@ant-design/icons';
import { useQuery } from '@tanstack/react-query';
import SuperAdminLayout from '@/features/super-admin/components/SuperAdminLayout';
import { superAdminService } from '@/services/api/superAdminService';

export default function SuperAdminSmtpQueuesPage() {
  const smtpQ = useQuery({ queryKey: ['super-admin', 'smtp'], queryFn: superAdminService.getSmtpStatus });
  const queuesQ = useQuery({ queryKey: ['super-admin', 'queues'], queryFn: superAdminService.getQueues });

  const queueCols = [
    { title: 'Queue Name', dataIndex: 'name', key: 'name' },
    {
      title: 'Status',
      dataIndex: 'available',
      key: 'available',
      render: (ok) => <Tag color={ok ? 'green' : 'red'}>{ok ? 'Available' : 'Unavailable'}</Tag>,
    },
    { title: 'Waiting', key: 'w', render: (_, r) => r.counts?.waiting ?? 0 },
    { title: 'Active', key: 'a', render: (_, r) => r.counts?.active ?? 0 },
    { title: 'Completed', key: 'c', render: (_, r) => r.counts?.completed ?? 0 },
    {
      title: 'Failed',
      key: 'f',
      render: (_, r) => (
        <Tag color={(r.counts?.failed ?? 0) > 0 ? 'red' : 'default'}>{r.counts?.failed ?? 0}</Tag>
      ),
    },
    { title: 'Delayed', key: 'd', render: (_, r) => r.counts?.delayed ?? 0 },
  ];

  return (
    <SuperAdminLayout>
      <Space orientation="vertical" size="large" style={{ width: '100%' }}>
        <Space style={{ justifyContent: 'space-between', width: '100%' }}>
          <Typography.Title level={3} style={{ margin: 0 }}>SMTP & Queue Monitoring</Typography.Title>
          <Button icon={<ReloadOutlined />} onClick={() => { smtpQ.refetch(); queuesQ.refetch(); }}>Refresh</Button>
        </Space>

        <Card title="SMTP Transport Status (Credentials Redacted)" loading={smtpQ.isLoading}>
          {smtpQ.error && <Alert type="error" showIcon title="Unable to load SMTP status." />}
          {smtpQ.data && (
            <Descriptions bordered column={{ xs: 1, md: 2 }}>
              <Descriptions.Item label="Configured">
                <Tag color={smtpQ.data.configured ? 'green' : 'orange'}>{smtpQ.data.configured ? 'Configured' : 'Unconfigured'}</Tag>
              </Descriptions.Item>
              <Descriptions.Item label="SMTP Enabled">
                <Tag color={smtpQ.data.enabled ? 'green' : 'default'}>{smtpQ.data.enabled ? 'ENABLED' : 'DISABLED (SMTP_ENABLED=false)'}</Tag>
              </Descriptions.Item>
              <Descriptions.Item label="Host / Port">{smtpQ.data.host ? `${smtpQ.data.host}:${smtpQ.data.port}` : '—'}</Descriptions.Item>
              <Descriptions.Item label="Connectivity">{smtpQ.data.connectivity?.message || '—'}</Descriptions.Item>
              <Descriptions.Item label="Last Successful Connection" span={2}>
                {smtpQ.data.lastSuccessfulConnection || 'Not recorded'}
              </Descriptions.Item>
            </Descriptions>
          )}
        </Card>

        <Card title="BullMQ Queues (Read-Only)">
          {queuesQ.error && <Alert type="error" showIcon title="Unable to load queue metrics." />}
          <Table rowKey="name" loading={queuesQ.isLoading} pagination={false} columns={queueCols} dataSource={queuesQ.data?.queues || []} />
        </Card>
      </Space>
    </SuperAdminLayout>
  );
}
