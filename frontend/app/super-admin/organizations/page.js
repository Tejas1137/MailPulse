'use client';

import { useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Descriptions,
  Drawer,
  Input,
  Modal,
  Select,
  Space,
  Table,
  Tag,
  Typography,
  message,
} from 'antd';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import dayjs from 'dayjs';
import SuperAdminLayout from '@/features/super-admin/components/SuperAdminLayout';
import { superAdminService } from '@/services/api/superAdminService';
import { useSuperAdminAuthStore } from '@/store/useSuperAdminAuthStore';

export default function SuperAdminOrganizationsPage() {
  const qc = useQueryClient();
  const [msgApi, holder] = message.useMessage();
  const admin = useSuperAdminAuthStore((s) => s.admin);
  const canManage = (admin?.permissions || []).includes('organizations.manage');

  const [search, setSearch] = useState('');
  const [status, setStatus] = useState(undefined);
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState(null);
  const [actionModal, setActionModal] = useState(null);
  const [reason, setReason] = useState('');

  const { data, isLoading, error } = useQuery({
    queryKey: ['super-admin', 'organizations', { search, status, page }],
    queryFn: () => superAdminService.getOrganizations({ search: search || undefined, status, page, limit: 20 }),
  });

  const { data: detail, isLoading: detailLoading } = useQuery({
    queryKey: ['super-admin', 'org-detail', selectedId],
    queryFn: () => superAdminService.getOrganization(selectedId),
    enabled: Boolean(selectedId),
  });

  const mutateStatus = useMutation({
    mutationFn: ({ orgId, action, reasonText }) =>
      action === 'suspend'
        ? superAdminService.suspendOrganization(orgId, reasonText)
        : superAdminService.reactivateOrganization(orgId, reasonText),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['super-admin', 'organizations'] });
      qc.invalidateQueries({ queryKey: ['super-admin', 'org-detail'] });
      msgApi.success('Organization status updated and recorded in audit log.');
      setActionModal(null);
      setReason('');
    },
    onError: (err) => {
      msgApi.error(err?.response?.data?.message || 'Could not update organization status.');
    },
  });

  const columns = [
    { title: 'Organization', dataIndex: 'name', key: 'name' },
    { title: 'Slug', dataIndex: 'slug', key: 'slug' },
    {
      title: 'Status',
      dataIndex: 'status',
      key: 'status',
      render: (s) => <Tag color={s === 'ACTIVE' ? 'green' : s === 'SUSPENDED' ? 'red' : 'orange'}>{s}</Tag>,
    },
    { title: 'Plan', dataIndex: 'planTier', key: 'planTier', render: (p) => <Tag>{String(p || 'free').toUpperCase()}</Tag> },
    { title: 'Members', dataIndex: 'memberCount', key: 'memberCount' },
    { title: 'Contacts', dataIndex: 'contactCount', key: 'contactCount' },
    { title: 'Created', dataIndex: 'createdAt', key: 'createdAt', render: (v) => dayjs(v).format('MMM D, YYYY') },
    {
      title: 'Actions',
      key: 'actions',
      render: (_, row) => (
        <Space>
          <Button size="small" onClick={() => setSelectedId(row.id)}>View</Button>
          {canManage && row.status !== 'SUSPENDED' && (
            <Button size="small" danger onClick={() => setActionModal({ org: row, action: 'suspend' })}>
              Suspend
            </Button>
          )}
          {canManage && row.status === 'SUSPENDED' && (
            <Button size="small" type="primary" onClick={() => setActionModal({ org: row, action: 'reactivate' })}>
              Reactivate
            </Button>
          )}
        </Space>
      ),
    },
  ];

  return (
    <SuperAdminLayout>
      {holder}
      <Space orientation="vertical" size="large" style={{ width: '100%' }}>
        <Typography.Title level={3} style={{ margin: 0 }}>Organizations</Typography.Title>
        {error && <Alert type="error" showIcon title="Failed to load organizations." />}
        <Card>
          <Space style={{ marginBottom: 16 }} wrap>
            <Input.Search
              placeholder="Search name or slug"
              allowClear
              onSearch={(v) => { setSearch(v); setPage(1); }}
              style={{ width: 260 }}
            />
            <Select
              allowClear
              placeholder="Filter status"
              style={{ width: 160 }}
              value={status}
              onChange={(v) => { setStatus(v); setPage(1); }}
              options={['ACTIVE', 'SUSPENDED', 'TRIAL', 'PAST_DUE', 'CANCELED'].map((v) => ({ value: v, label: v }))}
            />
          </Space>
          <Table
            rowKey="id"
            loading={isLoading}
            columns={columns}
            dataSource={data?.items || []}
            pagination={{ current: page, pageSize: 20, total: data?.pagination?.total || 0, onChange: setPage }}
          />
        </Card>
      </Space>

      <Drawer
        title={detail?.name || 'Organization Details'}
        open={Boolean(selectedId)}
        onClose={() => setSelectedId(null)}
        size="large"
        loading={detailLoading}
      >
        {detail && (
          <Descriptions bordered column={2}>
            <Descriptions.Item label="ID" span={2}>{detail.id}</Descriptions.Item>
            <Descriptions.Item label="Slug">{detail.slug}</Descriptions.Item>
            <Descriptions.Item label="Status">{detail.status}</Descriptions.Item>
            <Descriptions.Item label="Plan Tier">{detail.planTier}</Descriptions.Item>
            <Descriptions.Item label="Currency / Country">{detail.currency} / {detail.country || '—'}</Descriptions.Item>
            <Descriptions.Item label="Timezone">{detail.timezone}</Descriptions.Item>
            <Descriptions.Item label="Members">{detail.counts?.members ?? 0}</Descriptions.Item>
            <Descriptions.Item label="Contacts">{detail.counts?.contacts ?? 0}</Descriptions.Item>
            <Descriptions.Item label="Campaigns">{detail.counts?.campaigns ?? 0}</Descriptions.Item>
            <Descriptions.Item label="API Keys">{detail.counts?.apiKeys ?? 0}</Descriptions.Item>
            <Descriptions.Item label="Webhooks">{detail.counts?.webhookSubscriptions ?? 0}</Descriptions.Item>
          </Descriptions>
        )}
      </Drawer>

      <Modal
        title={actionModal ? `${actionModal.action === 'suspend' ? 'Suspend' : 'Reactivate'} ${actionModal.org.name}` : ''}
        open={Boolean(actionModal)}
        onCancel={() => { setActionModal(null); setReason(''); }}
        okText={actionModal?.action === 'suspend' ? 'Confirm Suspend' : 'Confirm Reactivate'}
        okButtonProps={{ danger: actionModal?.action === 'suspend', disabled: reason.trim().length < 5 }}
        confirmLoading={mutateStatus.isPending}
        onOk={() => mutateStatus.mutate({ orgId: actionModal.org.id, action: actionModal.action, reasonText: reason.trim() })}
      >
        <Typography.Paragraph type="secondary">
          Enter a clear administrative reason (minimum 5 characters). This action is permanently recorded in the platform audit log.
        </Typography.Paragraph>
        <Input.TextArea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Audit reason..." />
      </Modal>
    </SuperAdminLayout>
  );
}
