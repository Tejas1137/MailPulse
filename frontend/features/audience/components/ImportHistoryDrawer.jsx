'use client';

import { useState } from 'react';
import {
  Button,
  Drawer,
  Empty,
  Flex,
  Input,
  Modal,
  Popconfirm,
  Progress,
  Select,
  Space,
  Table,
  Tag,
  Tooltip,
  Typography,
  Alert,
  App,
} from 'antd';
import {
  DownloadOutlined,
  EyeOutlined,
  ReloadOutlined,
  StopOutlined,
} from '@ant-design/icons';
import {
  useCancelImportJob,
  useImportErrors,
  useImportJobsList,
} from '@/hooks/useImports';
import { downloadImportErrorsCsv } from '@/services/api/importsService';
import { formatDateTime } from '@/utils/formatDate';
import { getUserFriendlyErrorMessage } from '@/utils/handleApiError';

const STATUS_COLORS = {
  UPLOADED: 'default',
  QUEUED: 'processing',
  PROCESSING: 'blue',
  COMPLETED: 'success',
  COMPLETED_WITH_ERRORS: 'warning',
  FAILED: 'error',
  CANCELLED: 'default',
};

const TYPE_LABELS = {
  CONTACTS: 'Contacts',
  LIST_MEMBERS: 'List Members',
  TAG_ASSIGNMENTS: 'Tag Assignments',
  CUSTOM_FIELDS: 'Custom Fields',
};

function ImportErrorsModal({ importId, onClose }) {
  const { notification } = App.useApp();
  const [page, setPage] = useState(1);
  const [errorCode, setErrorCode] = useState('ALL');
  const [search, setSearch] = useState('');
  const { data, isLoading } = useImportErrors(
    importId,
    { page, limit: 20, errorCode, search },
    { enabled: Boolean(importId) },
  );

  const handleDownload = async () => {
    try {
      await downloadImportErrorsCsv(importId, { errorCode, search });
    } catch (err) {
      notification.error({
        title: 'Download failed',
        description: getUserFriendlyErrorMessage(err),
        placement: 'topRight',
      });
    }
  };

  return (
    <Modal
      open={Boolean(importId)}
      title="Import Row Errors & Verification Blocks"
      width={820}
      onCancel={onClose}
      footer={
        <Space>
          <Button icon={<DownloadOutlined />} onClick={handleDownload}>
            Download CSV Report
          </Button>
          <Button type="primary" onClick={onClose}>
            Close
          </Button>
        </Space>
      }
      destroyOnHidden
    >
      <Flex vertical gap="small">
        <Space wrap>
          <Input
            allowClear
            placeholder="Search email or message..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            style={{ width: 240 }}
          />
          <Select
            value={errorCode}
            style={{ width: 220 }}
            onChange={(val) => {
              setErrorCode(val);
              setPage(1);
            }}
            options={[
              { label: 'All error / gate codes', value: 'ALL' },
              { label: 'UNVERIFIED', value: 'UNVERIFIED' },
              { label: 'VERIFICATION_EXPIRED', value: 'VERIFICATION_EXPIRED' },
              { label: 'REJECTED_INVALID', value: 'REJECTED_INVALID' },
              { label: 'HOLD_UNKNOWN', value: 'HOLD_UNKNOWN' },
              { label: 'REJECTED_SPAMTRAP', value: 'REJECTED_SPAMTRAP' },
              { label: 'REJECTED_ABUSE', value: 'REJECTED_ABUSE' },
              { label: 'REJECTED_DO_NOT_MAIL', value: 'REJECTED_DO_NOT_MAIL' },
              { label: 'REJECTED_DISPOSABLE', value: 'REJECTED_DISPOSABLE' },
              { label: 'REJECTED_ROLE_BASED', value: 'REJECTED_ROLE_BASED' },
              { label: 'REJECTED_ROLE_BASED_CATCH_ALL', value: 'REJECTED_ROLE_BASED_CATCH_ALL' },
              { label: 'INVALID_EMAIL', value: 'INVALID_EMAIL' },
              { label: 'DUPLICATE_IN_FILE', value: 'DUPLICATE_IN_FILE' },
              { label: 'CONTACT_NOT_FOUND', value: 'CONTACT_NOT_FOUND' },
            ]}
          />
        </Space>
        <Table
          rowKey="id"
          size="small"
          loading={isLoading}
          dataSource={data?.items || []}
          pagination={{
            current: data?.pagination?.page || 1,
            pageSize: data?.pagination?.limit || 20,
            total: data?.pagination?.total || 0,
            onChange: setPage,
          }}
          columns={[
            { title: 'Row', dataIndex: 'rowNumber', width: 70 },
            { title: 'Email / Key', dataIndex: 'email', width: 200, render: (v) => v || '—' },
            { title: 'Code', dataIndex: 'errorCode', width: 210, render: (v) => <Tag>{v}</Tag> },
            { title: 'Message', dataIndex: 'message' },
          ]}
          locale={{ emptyText: <Empty description="No row errors match this filter." /> }}
        />
      </Flex>
    </Modal>
  );
}

export default function ImportHistoryDrawer({ open, defaultType = 'ALL', onClose }) {
  const { notification } = App.useApp();
  const [typeFilter, setTypeFilter] = useState(defaultType);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [page, setPage] = useState(1);
  const [errorJobId, setErrorJobId] = useState(null);

  const { data, isLoading, isFetching, isError, error, refetch } = useImportJobsList(
    { page, limit: 15, type: typeFilter, status: statusFilter },
    {
      enabled: open,
      refetchInterval: (query) => {
        const list = query.state.data?.items || [];
        return list.some((j) => j.status === 'QUEUED' || j.status === 'PROCESSING')
          ? 2500
          : false;
      },
    },
  );

  const cancelMutation = useCancelImportJob();

  const handleCancel = async (id) => {
    try {
      await cancelMutation.mutateAsync(id);
      notification.info({ title: 'Import cancellation requested', placement: 'topRight' });
    } catch (err) {
      notification.error({
        title: 'Cancel failed',
        description: getUserFriendlyErrorMessage(err),
        placement: 'topRight',
      });
    }
  };

  const handleDownloadCsv = async (id) => {
    try {
      await downloadImportErrorsCsv(id);
    } catch (err) {
      notification.error({
        title: 'Error report download failed',
        description: getUserFriendlyErrorMessage(err),
        placement: 'topRight',
      });
    }
  };

  const columns = [
    {
      title: 'File',
      dataIndex: 'originalFilename',
      key: 'originalFilename',
      ellipsis: true,
    },
    {
      title: 'Type',
      dataIndex: 'type',
      key: 'type',
      width: 140,
      render: (t) => <Tag>{TYPE_LABELS[t] || t}</Tag>,
    },
    {
      title: 'Status',
      dataIndex: 'status',
      key: 'status',
      width: 180,
      render: (status, record) => {
        const pct =
          record.totalRows > 0
            ? Math.min(100, Math.round(((record.processedRows || 0) * 100) / record.totalRows))
            : 0;
        return (
          <Flex vertical gap={2}>
            <Tag color={STATUS_COLORS[status] || 'default'}>
              {String(status).replace(/_/g, ' ')}
            </Tag>
            {status === 'PROCESSING' || status === 'QUEUED' ? (
              <Progress percent={pct} size="small" showInfo={false} />
            ) : null}
          </Flex>
        );
      },
    },
    {
      title: 'Rows (OK / Fail / Skip)',
      key: 'counts',
      width: 170,
      render: (_, r) => (
        <Typography.Text style={{ fontSize: 12 }}>
          {r.successfulRows ?? 0} / {r.failedRows ?? 0} / {r.skippedRows ?? 0} (of {r.totalRows ?? 0})
        </Typography.Text>
      ),
    },
    {
      title: 'Created',
      dataIndex: 'createdAt',
      key: 'createdAt',
      width: 150,
      render: (v) => (
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          {formatDateTime(v, 'YYYY-MM-DD HH:mm')}
        </Typography.Text>
      ),
    },
    {
      title: 'Actions',
      key: 'actions',
      width: 120,
      render: (_, r) => (
        <Space size={4}>
          {r.failedRows > 0 || r.skippedRows > 0 ? (
            <>
              <Tooltip title="View row errors">
                <Button
                  size="small"
                  type="text"
                  icon={<EyeOutlined />}
                  onClick={() => setErrorJobId(r.id)}
                />
              </Tooltip>
              <Tooltip title="Download error CSV">
                <Button
                  size="small"
                  type="text"
                  icon={<DownloadOutlined />}
                  onClick={() => handleDownloadCsv(r.id)}
                />
              </Tooltip>
            </>
          ) : null}
          {['UPLOADED', 'QUEUED', 'PROCESSING'].includes(r.status) ? (
            <Popconfirm title="Cancel this import?" onConfirm={() => handleCancel(r.id)}>
              <Tooltip title="Cancel import">
                <Button size="small" type="text" danger icon={<StopOutlined />} />
              </Tooltip>
            </Popconfirm>
          ) : null}
        </Space>
      ),
    },
  ];

  return (
    <>
      <Drawer
        open={open}
        title="Import History"
        size={900}
        onClose={onClose}
        destroyOnHidden
        extra={
          <Button
            icon={<ReloadOutlined />}
            loading={isFetching && !isLoading}
            onClick={() => refetch()}
          >
            Refresh
          </Button>
        }
      >
        <Flex vertical gap="middle">
          <Space wrap>
            <Select
              value={typeFilter}
              style={{ width: 170 }}
              onChange={(v) => {
                setTypeFilter(v);
                setPage(1);
              }}
              options={[
                { label: 'All types', value: 'ALL' },
                { label: 'Contacts', value: 'CONTACTS' },
                { label: 'List Members', value: 'LIST_MEMBERS' },
                { label: 'Tag Assignments', value: 'TAG_ASSIGNMENTS' },
                { label: 'Custom Fields', value: 'CUSTOM_FIELDS' },
              ]}
            />
            <Select
              value={statusFilter}
              style={{ width: 190 }}
              onChange={(v) => {
                setStatusFilter(v);
                setPage(1);
              }}
              options={[
                { label: 'All statuses', value: 'ALL' },
                { label: 'Queued', value: 'QUEUED' },
                { label: 'Processing', value: 'PROCESSING' },
                { label: 'Completed', value: 'COMPLETED' },
                { label: 'Completed w/ Errors', value: 'COMPLETED_WITH_ERRORS' },
                { label: 'Failed', value: 'FAILED' },
                { label: 'Cancelled', value: 'CANCELLED' },
              ]}
            />
          </Space>

          {isError ? (
            <Alert
              type="error"
              showIcon
              title="Could not load import history"
              description={getUserFriendlyErrorMessage(error)}
            />
          ) : (
            <Table
              rowKey="id"
              size="small"
              columns={columns}
              dataSource={data?.items || []}
              loading={isLoading || isFetching}
              scroll={{ x: 760 }}
              pagination={{
                current: data?.pagination?.page || 1,
                pageSize: data?.pagination?.limit || 15,
                total: data?.pagination?.total || 0,
                onChange: setPage,
              }}
              locale={{ emptyText: <Empty description="No import jobs yet." /> }}
            />
          )}
        </Flex>
      </Drawer>

      <ImportErrorsModal importId={errorJobId} onClose={() => setErrorJobId(null)} />
    </>
  );
}
