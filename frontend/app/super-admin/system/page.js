'use client';

import { Alert, Button, Card, Col, Row, Space, Statistic, Table, Tag, Typography } from 'antd';
import { ReloadOutlined } from '@ant-design/icons';
import { useQuery } from '@tanstack/react-query';
import SuperAdminLayout from '@/features/super-admin/components/SuperAdminLayout';
import { superAdminService } from '@/services/api/superAdminService';

export default function SuperAdminSystemPage() {
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['super-admin', 'system'],
    queryFn: superAdminService.getSystem,
  });

  return (
    <SuperAdminLayout>
      <Space orientation="vertical" size="large" style={{ width: '100%' }}>
        <Space style={{ justifyContent: 'space-between', width: '100%' }}>
          <Typography.Title level={3} style={{ margin: 0 }}>System Health</Typography.Title>
          <Button icon={<ReloadOutlined />} onClick={() => refetch()}>Refresh</Button>
        </Space>
        {error && <Alert type="error" showIcon title="Failed to load system health." />}
        <Row gutter={[16, 16]}>
          <Col xs={24} md={8}>
            <Card loading={isLoading} title="Backend API">
              <Tag color={data?.backend?.status === 'ok' ? 'green' : 'red'}>{data?.backend?.status || '—'}</Tag>
              <Statistic title="Uptime (s)" value={data?.backend?.uptimeSeconds ?? 0} style={{ marginTop: 12 }} />
            </Card>
          </Col>
          <Col xs={24} md={8}>
            <Card loading={isLoading} title="MySQL Database">
              <Tag color={data?.database?.status === 'ok' ? 'green' : 'red'}>{data?.database?.status || '—'}</Tag>
              <Statistic title="Latency (ms)" value={data?.database?.latencyMs ?? 0} style={{ marginTop: 12 }} />
            </Card>
          </Col>
          <Col xs={24} md={8}>
            <Card loading={isLoading} title="Redis Broker">
              <Tag color={data?.redis?.status === 'ok' ? 'green' : 'red'}>{data?.redis?.status || '—'}</Tag>
              <Statistic title="Latency (ms)" value={data?.redis?.latencyMs ?? 0} style={{ marginTop: 12 }} />
            </Card>
          </Col>
        </Row>

        <Card title="Recent Sanitized Queue Errors">
          <Table
            rowKey={(r) => `${r.queue}-${r.jobId}`}
            pagination={false}
            dataSource={data?.recentErrors || []}
            columns={[
              { title: 'Queue', dataIndex: 'queue', key: 'queue' },
              { title: 'Job ID', dataIndex: 'jobId', key: 'jobId' },
              { title: 'Name', dataIndex: 'jobName', key: 'jobName' },
              { title: 'Reason (Sanitized)', dataIndex: 'reason', key: 'reason' },
            ]}
          />
        </Card>
      </Space>
    </SuperAdminLayout>
  );
}
