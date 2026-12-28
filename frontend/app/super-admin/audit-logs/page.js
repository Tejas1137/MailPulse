'use client';

import { useState } from 'react';
import { Alert, Card, Input, Space, Table, Tag, Typography } from 'antd';
import { useQuery } from '@tanstack/react-query';
import dayjs from 'dayjs';
import SuperAdminLayout from '@/features/super-admin/components/SuperAdminLayout';
import { superAdminService } from '@/services/api/superAdminService';

export default function SuperAdminAuditLogsPage() {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  const { data, isLoading, error } = useQuery({
    queryKey: ['super-admin', 'audit-logs', { search, page }],
    queryFn: () => superAdminService.getAuditLogs({ search: search || undefined, page, limit: 25 }),
  });

  const columns = [
    { title: 'Timestamp', dataIndex: 'createdAt', key: 'createdAt', render: (v) => dayjs(v).format('MMM D, YYYY HH:mm:ss') },
    { title: 'Action', dataIndex: 'action', key: 'action', render: (a) => <Tag color="blue">{a}</Tag> },
    { title: 'Admin', key: 'admin', render: (_, r) => r.platformAdmin?.email || 'System / Unknown' },
    { title: 'Target', key: 'target', render: (_, r) => `${r.targetType}${r.targetId ? `:${r.targetId.slice(0, 8)}…` : ''}` },
    { title: 'Reason', dataIndex: 'reason', key: 'reason', render: (v) => v || '—' },
    { title: 'IP', dataIndex: 'ipAddress', key: 'ip', render: (v) => v || '—' },
  ];

  return (
    <SuperAdminLayout>
      <Space orientation="vertical" size="large" style={{ width: '100%' }}>
        <Typography.Title level={3} style={{ margin: 0 }}>Immutable Platform Audit Logs</Typography.Title>
        <Alert type="info" showIcon title="Append-only security record" description="Platform audit logs cannot be modified or deleted through application APIs." />
        {error && <Alert type="error" showIcon title="Failed to load audit logs (SUPER_ADMIN or SECURITY_ADMIN role required)." />}
        <Card>
          <Input.Search placeholder="Search action, reason, or target ID" allowClear onSearch={(v) => { setSearch(v); setPage(1); }} style={{ width: 320, marginBottom: 16 }} />
          <Table rowKey="id" loading={isLoading} columns={columns} dataSource={data?.items || []} pagination={{ current: page, pageSize: 25, total: data?.pagination?.total || 0, onChange: setPage }} />
        </Card>
      </Space>
    </SuperAdminLayout>
  );
}
