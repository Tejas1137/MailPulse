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

export default function SuperAdminUsersPage() {
  const qc = useQueryClient();
  const [msgApi, holder] = message.useMessage();
  const admin = useSuperAdminAuthStore((s) => s.admin);
  const canManage = (admin?.permissions || []).includes('users.manage');

  const [search, setSearch] = useState('');
  const [status, setStatus] = useState(undefined);
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState(null);
  const [actionModal, setActionModal] = useState(null);
  const [reason, setReason] = useState('');

  const { data, isLoading, error } = useQuery({
    queryKey: ['super-admin', 'users', { search, status, page }],
    queryFn: () => superAdminService.getUsers({ search: search || undefined, status, page, limit: 20 }),
  });

  const { data: detail, isLoading: detailLoading } = useQuery({
    queryKey: ['super-admin', 'user-detail', selectedId],
    queryFn: () => superAdminService.getUser(selectedId),
    enabled: Boolean(selectedId),
  });

  const mutateUser = useMutation({
    mutationFn: ({ userId, action, reasonText }) => {
      if (action === 'suspend') return superAdminService.suspendUser(userId, reasonText);
      if (action === 'reactivate') return superAdminService.reactivateUser(userId, reasonText);
      return superAdminService.revokeUserSessions(userId, reasonText);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['super-admin', 'users'] });
      qc.invalidateQueries({ queryKey: ['super-admin', 'user-detail'] });
      msgApi.success('User action completed and audited.');
      setActionModal(null);
      setReason('');
    },
    onError: (err) => {
      msgApi.error(err?.response?.data?.message || 'Action failed.');
    },
  });

  const columns = [
    { title: 'Name', key: 'name', render: (_, r) => `${r.firstName} ${r.lastName}` },
    { title: 'Email', dataIndex: 'email', key: 'email' },
    {
      title: 'Status',
      dataIndex: 'status',
      key: 'status',
      render: (s) => <Tag color={s === 'ACTIVE' ? 'green' : s === 'SUSPENDED' ? 'red' : 'default'}>{s}</Tag>,
    },
    {
      title: 'Organizations',
      key: 'orgs',
      render: (_, r) => (r.memberships || []).map((m) => `${m.organization?.name} (${m.role?.slug})`).join(', ') || '—',
    },
    { title: 'Created', dataIndex: 'createdAt', key: 'createdAt', render: (v) => dayjs(v).format('MMM D, YYYY') },
    {
      title: 'Actions',
      key: 'actions',
      render: (_, row) => (
        <Space>
          <Button size="small" onClick={() => setSelectedId(row.id)}>View</Button>
          {canManage && row.status !== 'SUSPENDED' && (
            <Button size="small" danger onClick={() => setActionModal({ user: row, action: 'suspend' })}>Suspend</Button>
          )}
          {canManage && row.status === 'SUSPENDED' && (
            <Button size="small" type="primary" onClick={() => setActionModal({ user: row, action: 'reactivate' })}>Reactivate</Button>
          )}
          {canManage && (
            <Button size="small" onClick={() => setActionModal({ user: row, action: 'revoke' })}>Revoke Sessions</Button>
          )}
        </Space>
      ),
    },
  ];

  return (
    <SuperAdminLayout>
      {holder}
      <Space orientation="vertical" size="large" style={{ width: '100%' }}>
        <Typography.Title level={3} style={{ margin: 0 }}>Platform Users</Typography.Title>
        {error && <Alert type="error" showIcon title="Failed to load users." />}
        <Card>
          <Space style={{ marginBottom: 16 }} wrap>
            <Input.Search placeholder="Search name or email" allowClear onSearch={(v) => { setSearch(v); setPage(1); }} style={{ width: 260 }} />
            <Select
              allowClear
              placeholder="Filter status"
              style={{ width: 160 }}
              value={status}
              onChange={(v) => { setStatus(v); setPage(1); }}
              options={['ACTIVE', 'SUSPENDED', 'INVITED', 'DISABLED'].map((v) => ({ value: v, label: v }))}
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

      <Drawer title={detail?.email || 'User Details'} open={Boolean(selectedId)} onClose={() => setSelectedId(null)} size="large" loading={detailLoading}>
        {detail && (
          <Descriptions bordered column={2}>
            <Descriptions.Item label="Name">{detail.firstName} {detail.lastName}</Descriptions.Item>
            <Descriptions.Item label="Status">{detail.status}</Descriptions.Item>
            <Descriptions.Item label="Email Verified">{detail.isEmailVerified ? 'Yes' : 'No'}</Descriptions.Item>
            <Descriptions.Item label="Active Sessions">{detail.activeSessionCount}</Descriptions.Item>
            <Descriptions.Item label="Failed Logins">{detail.failedLoginAttempts}</Descriptions.Item>
            <Descriptions.Item label="Last Login">{detail.lastLoginAt ? dayjs(detail.lastLoginAt).format('MMM D, YYYY HH:mm') : '—'}</Descriptions.Item>
          </Descriptions>
        )}
      </Drawer>

      <Modal
        title={actionModal ? `${actionModal.action.toUpperCase()}: ${actionModal.user.email}` : ''}
        open={Boolean(actionModal)}
        onCancel={() => { setActionModal(null); setReason(''); }}
        okText="Confirm"
        okButtonProps={{ danger: actionModal?.action === 'suspend', disabled: reason.trim().length < 5 }}
        confirmLoading={mutateUser.isPending}
        onOk={() => mutateUser.mutate({ userId: actionModal.user.id, action: actionModal.action, reasonText: reason.trim() })}
      >
        <Typography.Paragraph type="secondary">Provide an audit reason (at least 5 characters).</Typography.Paragraph>
        <Input.TextArea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Audit reason..." />
      </Modal>
    </SuperAdminLayout>
  );
}
