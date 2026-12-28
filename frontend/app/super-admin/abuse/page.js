'use client';

import { useState } from 'react';
import { Alert, Card, Col, Input, Row, Select, Space, Statistic, Table, Tag, Typography } from 'antd';
import { useQuery } from '@tanstack/react-query';
import dayjs from 'dayjs';
import SuperAdminLayout from '@/features/super-admin/components/SuperAdminLayout';
import { superAdminService } from '@/services/api/superAdminService';

export default function SuperAdminAbusePage() {
  const [category, setCategory] = useState('all');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  const { data, isLoading, error } = useQuery({
    queryKey: ['super-admin', 'abuse', { category, search, page }],
    queryFn: () => superAdminService.getAbuse({ category, search: search || undefined, page, limit: 20 }),
  });

  const s = data?.summary || {};

  const columns =
    category === 'suppressions'
      ? [
          { title: 'Email', dataIndex: 'normalizedEmail', key: 'email' },
          { title: 'Organization', key: 'org', render: (_, r) => r.organization?.name || '—' },
          { title: 'Reason', dataIndex: 'reason', key: 'reason', render: (v) => <Tag color="red">{v}</Tag> },
          { title: 'Source', dataIndex: 'source', key: 'source' },
          { title: 'Created', dataIndex: 'createdAt', key: 'createdAt', render: (v) => dayjs(v).format('MMM D, YYYY HH:mm') },
        ]
      : category === 'auth_failures'
        ? [
            { title: 'Action', dataIndex: 'action', key: 'action', render: (v) => <Tag color="orange">{v}</Tag> },
            { title: 'Reason', dataIndex: 'reason', key: 'reason' },
            { title: 'IP', dataIndex: 'ipAddress', key: 'ip' },
            { title: 'Time', dataIndex: 'createdAt', key: 'createdAt', render: (v) => dayjs(v).format('MMM D, YYYY HH:mm') },
          ]
        : [
            { title: 'Event', dataIndex: 'eventType', key: 'type', render: (v) => <Tag color={v === 'COMPLAINED' ? 'red' : 'orange'}>{v}</Tag> },
            { title: 'Email', dataIndex: 'email', key: 'email' },
            { title: 'Organization', key: 'org', render: (_, r) => r.organization?.name || '—' },
            { title: 'Campaign', key: 'camp', render: (_, r) => r.campaign?.name || '—' },
            { title: 'Occurred', dataIndex: 'occurredAt', key: 'occurredAt', render: (v) => dayjs(v).format('MMM D, YYYY HH:mm') },
          ];

  return (
    <SuperAdminLayout>
      <Space orientation="vertical" size="large" style={{ width: '100%' }}>
        <Typography.Title level={3} style={{ margin: 0 }}>Abuse & Security Monitoring</Typography.Title>
        <Alert type="info" showIcon title="Compliance Safeguard" description="Suppression entries and withdrawn consent cannot be automatically removed or restored from this interface." />
        {error && <Alert type="error" showIcon title="Failed to load abuse monitoring data." />}
        <Row gutter={[16, 16]}>
          <Col xs={12} md={4}><Card size="small"><Statistic title="Bounces" value={s.bounceCount ?? 0} /></Card></Col>
          <Col xs={12} md={4}><Card size="small"><Statistic title="Complaints" value={s.complaintCount ?? 0} /></Card></Col>
          <Col xs={12} md={4}><Card size="small"><Statistic title="Unsubscribes" value={s.unsubscribeCount ?? 0} /></Card></Col>
          <Col xs={12} md={4}><Card size="small"><Statistic title="Suppressions" value={s.suppressionCount ?? 0} /></Card></Col>
          <Col xs={12} md={4}><Card size="small"><Statistic title="Locked Users" value={s.lockedUsers ?? 0} /></Card></Col>
          <Col xs={12} md={4}><Card size="small"><Statistic title="Failed Admin Logins" value={s.failedPlatformLogins ?? 0} /></Card></Col>
        </Row>
        <Card>
          <Space style={{ marginBottom: 16 }} wrap>
            <Select
              value={category}
              onChange={(v) => { setCategory(v); setPage(1); }}
              style={{ width: 200 }}
              options={[
                { value: 'all', label: 'All Events' },
                { value: 'bounces', label: 'Bounces' },
                { value: 'complaints', label: 'Complaints' },
                { value: 'unsubscribes', label: 'Unsubscribes' },
                { value: 'suppressions', label: 'Suppressions' },
                { value: 'auth_failures', label: 'Admin Auth Failures' },
              ]}
            />
            <Input.Search placeholder="Search email" allowClear onSearch={(v) => { setSearch(v); setPage(1); }} style={{ width: 240 }} />
          </Space>
          <Table rowKey="id" loading={isLoading} columns={columns} dataSource={data?.items || []} pagination={{ current: page, pageSize: 20, total: data?.pagination?.total || 0, onChange: setPage }} />
        </Card>
      </Space>
    </SuperAdminLayout>
  );
}
