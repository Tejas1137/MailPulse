'use client';

import { useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Descriptions,
  Drawer,
  Input,
  Space,
  Table,
  Tag,
  Typography,
} from 'antd';
import { useQuery } from '@tanstack/react-query';
import dayjs from 'dayjs';
import SuperAdminLayout from '@/features/super-admin/components/SuperAdminLayout';
import { superAdminService } from '@/services/api/superAdminService';

export default function SuperAdminCampaignsPage() {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState(null);

  const { data, isLoading, error } = useQuery({
    queryKey: ['super-admin', 'campaigns', { search, page }],
    queryFn: () => superAdminService.getCampaigns({ search: search || undefined, page, limit: 20 }),
  });

  const { data: detail, isLoading: detailLoading } = useQuery({
    queryKey: ['super-admin', 'campaign-detail', selectedId],
    queryFn: () => superAdminService.getCampaign(selectedId),
    enabled: Boolean(selectedId),
  });

  const columns = [
    { title: 'Campaign', dataIndex: 'name', key: 'name' },
    { title: 'Organization', key: 'org', render: (_, r) => r.organization?.name || '—' },
    { title: 'Status', dataIndex: 'status', key: 'status', render: (s) => <Tag>{s}</Tag> },
    { title: 'Recipients', dataIndex: 'recipientCount', key: 'recipientCount' },
    { title: 'SMTP Accepted', dataIndex: 'sentCount', key: 'sentCount' },
    { title: 'Bounces', dataIndex: 'bouncedCount', key: 'bouncedCount' },
    { title: 'Complaints', dataIndex: 'complainedCount', key: 'complainedCount' },
    { title: 'Created', dataIndex: 'createdAt', key: 'createdAt', render: (v) => dayjs(v).format('MMM D, YYYY') },
    { title: 'Action', key: 'action', render: (_, r) => <Button size="small" onClick={() => setSelectedId(r.id)}>Inspect</Button> },
  ];

  return (
    <SuperAdminLayout>
      <Space orientation="vertical" size="large" style={{ width: '100%' }}>
        <Typography.Title level={3} style={{ margin: 0 }}>Campaign Monitoring (Read-Only)</Typography.Title>
        <Alert type="info" showIcon title="Read-only visibility" description="Platform admins cannot send campaigns on behalf of customers or bypass consent, verification, or suppression checks." />
        {error && <Alert type="error" showIcon title="Failed to load campaigns." />}
        <Card>
          <Input.Search placeholder="Search campaign name" allowClear onSearch={(v) => { setSearch(v); setPage(1); }} style={{ width: 260, marginBottom: 16 }} />
          <Table rowKey="id" loading={isLoading} columns={columns} dataSource={data?.items || []} pagination={{ current: page, pageSize: 20, total: data?.pagination?.total || 0, onChange: setPage }} />
        </Card>
      </Space>

      <Drawer title={detail?.name || 'Campaign Details'} open={Boolean(selectedId)} onClose={() => setSelectedId(null)} size="large" loading={detailLoading}>
        {detail && (
          <Descriptions bordered column={2}>
            <Descriptions.Item label="Organization" span={2}>{detail.organization?.name}</Descriptions.Item>
            <Descriptions.Item label="Status">{detail.status}</Descriptions.Item>
            <Descriptions.Item label="Subject">{detail.subject || '—'}</Descriptions.Item>
            <Descriptions.Item label="SMTP Accepted">{detail.sentCount}</Descriptions.Item>
            <Descriptions.Item label="Confirmed Delivered">{detail.deliveredCount}</Descriptions.Item>
            <Descriptions.Item label="Hard / Soft Bounces">{detail.hardBounceCount} / {detail.softBounceCount}</Descriptions.Item>
            <Descriptions.Item label="Complaints / Unsubs">{detail.complainedCount} / {detail.unsubscribeCount}</Descriptions.Item>
          </Descriptions>
        )}
      </Drawer>
    </SuperAdminLayout>
  );
}
