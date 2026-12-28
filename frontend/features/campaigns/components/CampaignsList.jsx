'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Alert,
  App,
  Button,
  Card,
  Empty,
  Flex,
  Input,
  Popconfirm,
  Select,
  Space,
  Table,
  Tag,
  Tooltip,
  Typography,
} from 'antd';
import {
  CopyOutlined,
  DeleteOutlined,
  EditOutlined,
  EyeOutlined,
  PlusOutlined,
  ReloadOutlined,
  SearchOutlined,
} from '@ant-design/icons';
import PageHeader from '@/components/layout/PageHeader';
import { ROUTES } from '@/constants/routes';
import {
  useCampaigns,
  useDeleteCampaign,
  useDuplicateCampaign,
} from '@/hooks/useCampaigns';
import { useAuthStore } from '@/store/useAuthStore';
import { formatDateTime } from '@/utils/formatDate';
import { getUserFriendlyErrorMessage } from '@/utils/handleApiError';
import {
  CAMPAIGN_STATUS_FILTER_OPTIONS,
  CAMPAIGN_STATUS_META,
  extractCampaignPermissions,
} from '../constants/campaignConstants';

export default function CampaignsList() {
  const router = useRouter();
  const { notification } = App.useApp();
  const membership = useAuthStore((state) => state.membership);
  const perms = extractCampaignPermissions(membership);

  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [page, setPage] = useState(1);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const { data, isLoading, isFetching, isError, error, refetch } = useCampaigns(
    {
      page,
      limit: 20,
      search: debouncedSearch,
      status: statusFilter,
    },
    { enabled: perms.canReadCampaigns },
  );

  const duplicateMutation = useDuplicateCampaign();
  const deleteMutation = useDeleteCampaign();

  const handleDuplicate = async (campaign) => {
    try {
      const created = await duplicateMutation.mutateAsync(campaign.id);
      notification.success({
        title: 'Campaign duplicated',
        description: `Created "${created?.name}" as a DRAFT.`,
        placement: 'topRight',
      });
    } catch (err) {
      notification.error({
        title: 'Could not duplicate campaign',
        description: getUserFriendlyErrorMessage(err),
        placement: 'topRight',
      });
    }
  };

  const handleDelete = async (campaign) => {
    try {
      await deleteMutation.mutateAsync(campaign.id);
      notification.success({
        title: 'Campaign deleted',
        description: `"${campaign.name}" has been removed.`,
        placement: 'topRight',
      });
    } catch (err) {
      notification.error({
        title: 'Could not delete campaign',
        description: getUserFriendlyErrorMessage(err),
        placement: 'topRight',
      });
    }
  };

  const columns = [
    {
      title: 'Campaign',
      dataIndex: 'name',
      key: 'name',
      render: (name, r) => (
        <Flex vertical gap={2}>
          <Typography.Text strong>{name}</Typography.Text>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            {r.subject || 'No subject set'}
          </Typography.Text>
        </Flex>
      ),
    },
    {
      title: 'Status',
      dataIndex: 'status',
      key: 'status',
      width: 120,
      render: (status) => {
        const meta = CAMPAIGN_STATUS_META[status] || { label: status, color: 'default' };
        return <Tag color={meta.color}>{meta.label}</Tag>;
      },
    },
    {
      title: 'Recipients',
      key: 'recipients',
      width: 185,
      render: (_, r) => (
        <Space size={4} wrap>
          <Typography.Text strong>{r.eligibleCount ?? 0}</Typography.Text>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            / {r.recipientCount ?? 0} total
          </Typography.Text>
          {(r.catchAllCount ?? 0) > 0 ? (
            <Tooltip title="Includes catch-all domains (higher bounce risk)">
              <Tag color="warning">{r.catchAllCount} catch-all</Tag>
            </Tooltip>
          ) : null}
        </Space>
      ),
    },
    {
      title: 'Sent',
      dataIndex: 'sentCount',
      key: 'sentCount',
      width: 80,
      render: (v) => v ?? 0,
    },
    {
      title: 'Created',
      dataIndex: 'createdAt',
      key: 'createdAt',
      width: 145,
      render: (v) => (
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          {formatDateTime(v, 'YYYY-MM-DD HH:mm')}
        </Typography.Text>
      ),
    },
    {
      title: 'Scheduled',
      dataIndex: 'scheduledAt',
      key: 'scheduledAt',
      width: 145,
      render: (v) =>
        v ? (
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            {formatDateTime(v, 'YYYY-MM-DD HH:mm')}
          </Typography.Text>
        ) : (
          '—'
        ),
    },
    {
      title: 'Updated',
      dataIndex: 'updatedAt',
      key: 'updatedAt',
      width: 145,
      render: (v) => (
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          {formatDateTime(v, 'YYYY-MM-DD HH:mm')}
        </Typography.Text>
      ),
    },
    {
      title: 'Actions',
      key: 'actions',
      width: 145,
      render: (_, r) => (
        <Space size={2}>
          <Tooltip title={perms.canUpdateCampaigns ? 'View / Edit campaign' : 'View campaign'}>
            <Button
              size="small"
              type="text"
              icon={perms.canUpdateCampaigns ? <EditOutlined /> : <EyeOutlined />}
              onClick={() => router.push(ROUTES.CAMPAIGN_DETAIL(r.id))}
              aria-label="Open campaign"
            />
          </Tooltip>
          {perms.canCreateCampaigns ? (
            <Tooltip title="Duplicate campaign">
              <Button
                size="small"
                type="text"
                icon={<CopyOutlined />}
                onClick={() => handleDuplicate(r)}
                aria-label="Duplicate campaign"
              />
            </Tooltip>
          ) : null}
          {perms.canDeleteCampaigns ? (
            <Popconfirm
              title="Delete campaign?"
              description="This removes the campaign from your workspace. Contacts and templates are not affected."
              okText="Delete"
              okButtonProps={{ danger: true }}
              onConfirm={() => handleDelete(r)}
            >
              <Tooltip title="Delete campaign">
                <Button
                  size="small"
                  type="text"
                  danger
                  icon={<DeleteOutlined />}
                  aria-label="Delete campaign"
                />
              </Tooltip>
            </Popconfirm>
          ) : null}
        </Space>
      ),
    },
  ];

  return (
    <Flex vertical gap="large">
      <PageHeader
        title="Campaigns"
        subtitle="Create, configure, validate, and prepare email campaigns with strict verification and consent checks."
        extra={
          <Space wrap>
            <Button
              icon={<ReloadOutlined />}
              loading={isFetching && !isLoading}
              onClick={() => refetch()}
            >
              Refresh
            </Button>
            {perms.canCreateCampaigns ? (
              <Button
                type="primary"
                icon={<PlusOutlined />}
                onClick={() => router.push(ROUTES.CAMPAIGNS_CREATE)}
              >
                Create Campaign
              </Button>
            ) : null}
          </Space>
        }
      />

      <Alert
        type="info"
        showIcon
        title="Campaign Management Foundation"
        description="Campaigns can be drafted, linked to templates, previewed against verified & consented recipients, and marked READY. Email delivery and scheduling execution will be enabled in the next phase."
      />

      {isError ? (
        <Alert
          type="error"
          showIcon
          title="Could not load campaigns"
          description={getUserFriendlyErrorMessage(error)}
        />
      ) : null}

      <Card>
        <Flex vertical gap="middle">
          <Space wrap>
            <Input
              allowClear
              prefix={<SearchOutlined />}
              placeholder="Search campaign name or subject..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              style={{ width: 280 }}
            />
            <Select
              value={statusFilter}
              style={{ width: 170 }}
              onChange={(v) => {
                setStatusFilter(v);
                setPage(1);
              }}
              options={CAMPAIGN_STATUS_FILTER_OPTIONS}
            />
          </Space>

          <Table
            rowKey="id"
            size="middle"
            loading={isLoading}
            columns={columns}
            dataSource={data?.items || []}
            scroll={{ x: 1020 }}
            pagination={{
              current: data?.pagination?.page || page,
              pageSize: data?.pagination?.limit || 20,
              total: data?.pagination?.total || 0,
              onChange: setPage,
            }}
            locale={{
              emptyText: (
                <Empty description="No campaigns yet.">
                  {perms.canCreateCampaigns ? (
                    <Button
                      type="primary"
                      icon={<PlusOutlined />}
                      onClick={() => router.push(ROUTES.CAMPAIGNS_CREATE)}
                    >
                      Create Your First Campaign
                    </Button>
                  ) : null}
                </Empty>
              ),
            }}
          />
        </Flex>
      </Card>
    </Flex>
  );
}
