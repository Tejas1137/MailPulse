'use client';

import { useEffect, useState } from 'react';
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
  SyncOutlined,
} from '@ant-design/icons';
import PageHeader from '@/components/layout/PageHeader';
import {
  useDeleteSegment,
  useDuplicateSegment,
  useRefreshSegmentCount,
  useSegments,
} from '@/hooks/useSegments';
import { useAuthStore } from '@/store/useAuthStore';
import { formatDateTime } from '@/utils/formatDate';
import { getUserFriendlyErrorMessage } from '@/utils/handleApiError';
import { extractAudiencePermissions } from '../constants/audienceConstants';
import SegmentBuilderDrawer from './SegmentBuilderDrawer';
import SegmentContactsDrawer from './SegmentContactsDrawer';

export default function SegmentsManager() {
  const { notification } = App.useApp();
  const membership = useAuthStore((state) => state.membership);
  const perms = extractAudiencePermissions(membership);

  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [matchTypeFilter, setMatchTypeFilter] = useState('ALL_TYPES');
  const [page, setPage] = useState(1);

  const [builderOpen, setBuilderOpen] = useState(false);
  const [editingSegment, setEditingSegment] = useState(null);
  const [viewingSegment, setViewingSegment] = useState(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const { data, isLoading, isFetching, isError, error, refetch } = useSegments(
    {
      page,
      limit: 20,
      search: debouncedSearch,
      matchType: matchTypeFilter,
    },
    { enabled: perms.canReadSegments },
  );

  const duplicateMutation = useDuplicateSegment();
  const deleteMutation = useDeleteSegment();
  const refreshCountMutation = useRefreshSegmentCount();

  const handleDuplicate = async (seg) => {
    try {
      await duplicateMutation.mutateAsync(seg.id);
      notification.success({
        title: 'Segment duplicated',
        description: `Created a copy of "${seg.name}".`,
        placement: 'topRight',
      });
    } catch (err) {
      notification.error({
        title: 'Could not duplicate segment',
        description: getUserFriendlyErrorMessage(err),
        placement: 'topRight',
      });
    }
  };

  const handleDelete = async (seg) => {
    try {
      await deleteMutation.mutateAsync(seg.id);
      notification.success({
        title: 'Segment deleted',
        description: `"${seg.name}" was removed.`,
        placement: 'topRight',
      });
    } catch (err) {
      notification.error({
        title: 'Could not delete segment',
        description: getUserFriendlyErrorMessage(err),
        placement: 'topRight',
      });
    }
  };

  const handleRecount = async (seg) => {
    try {
      const updated = await refreshCountMutation.mutateAsync(seg.id);
      notification.success({
        title: 'Count refreshed',
        description: `${updated?.totalCount ?? 0} total (${updated?.eligibleCount ?? 0} campaign eligible).`,
        placement: 'topRight',
      });
    } catch (err) {
      notification.error({
        title: 'Could not refresh count',
        description: getUserFriendlyErrorMessage(err),
        placement: 'topRight',
      });
    }
  };

  const columns = [
    {
      title: 'Segment',
      dataIndex: 'name',
      key: 'name',
      render: (name, r) => (
        <Flex vertical gap={2}>
          <Typography.Text strong>{name}</Typography.Text>
          {r.description ? (
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              {r.description}
            </Typography.Text>
          ) : null}
        </Flex>
      ),
    },
    {
      title: 'Match',
      dataIndex: 'matchType',
      key: 'matchType',
      width: 110,
      render: (v) => (
        <Tag color={v === 'ANY' ? 'purple' : 'blue'}>
          {v === 'ANY' ? 'ANY (OR)' : 'ALL (AND)'}
        </Tag>
      ),
    },
    {
      title: 'Contacts',
      dataIndex: 'cachedCount',
      key: 'cachedCount',
      width: 110,
      render: (v) => <Typography.Text strong>{v ?? 0}</Typography.Text>,
    },
    {
      title: 'Campaign Eligible',
      key: 'eligible',
      width: 170,
      render: (_, r) => (
        <Space size={4} wrap>
          <Tag color="success">{r.cachedEligibleCount ?? 0} eligible</Tag>
          {(r.cachedCatchAllCount ?? 0) > 0 ? (
            <Tooltip title="Includes catch-all domains (higher bounce risk)">
              <Tag color="warning">{r.cachedCatchAllCount} catch-all</Tag>
            </Tooltip>
          ) : null}
        </Space>
      ),
    },
    {
      title: 'Last Updated',
      dataIndex: 'updatedAt',
      key: 'updatedAt',
      width: 165,
      render: (v) => (
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          {formatDateTime(v, 'YYYY-MM-DD HH:mm')}
        </Typography.Text>
      ),
    },
    {
      title: 'Actions',
      key: 'actions',
      width: 210,
      render: (_, r) => (
        <Space size={2}>
          <Tooltip title="View matching contacts">
            <Button
              size="small"
              type="text"
              icon={<EyeOutlined />}
              onClick={() => setViewingSegment(r)}
              aria-label="View matching contacts"
            />
          </Tooltip>
          <Tooltip title="Refresh live count">
            <Button
              size="small"
              type="text"
              icon={<SyncOutlined />}
              onClick={() => handleRecount(r)}
              aria-label="Refresh count"
            />
          </Tooltip>
          {perms.canManageSegments ? (
            <>
              <Tooltip title="Edit segment">
                <Button
                  size="small"
                  type="text"
                  icon={<EditOutlined />}
                  onClick={() => {
                    setEditingSegment(r);
                    setBuilderOpen(true);
                  }}
                  aria-label="Edit segment"
                />
              </Tooltip>
              <Tooltip title="Duplicate segment">
                <Button
                  size="small"
                  type="text"
                  icon={<CopyOutlined />}
                  onClick={() => handleDuplicate(r)}
                  aria-label="Duplicate segment"
                />
              </Tooltip>
              <Popconfirm
                title="Delete segment?"
                description="Contacts will not be deleted. Only this saved segment rule will be removed."
                okText="Delete"
                okButtonProps={{ danger: true }}
                onConfirm={() => handleDelete(r)}
              >
                <Tooltip title="Delete segment">
                  <Button
                    size="small"
                    type="text"
                    danger
                    icon={<DeleteOutlined />}
                    aria-label="Delete segment"
                  />
                </Tooltip>
              </Popconfirm>
            </>
          ) : null}
        </Space>
      ),
    },
  ];

  return (
    <Flex vertical gap="large">
      <PageHeader
        title="Audience Segments"
        subtitle="Build dynamic AND/OR audience rules across contact profiles, consent, email verification, lists, tags, and custom fields."
        extra={
          <Space wrap>
            <Button
              icon={<ReloadOutlined />}
              loading={isFetching && !isLoading}
              onClick={() => refetch()}
            >
              Refresh
            </Button>
            {perms.canManageSegments ? (
              <Button
                type="primary"
                icon={<PlusOutlined />}
                onClick={() => {
                  setEditingSegment(null);
                  setBuilderOpen(true);
                }}
              >
                Create Segment
              </Button>
            ) : null}
          </Space>
        }
      />

      <Alert
        type="info"
        showIcon
        title="Campaign Eligibility Policy"
        description="Saved segments can analyze any audience subset. Campaign-eligible counts strictly require BOTH a fresh VALID or CATCH_ALL email verification AND GRANTED marketing consent (excluding unsubscribed, bounced, complained, and risky addresses)."
      />

      {isError ? (
        <Alert
          type="error"
          showIcon
          title="Could not load segments"
          description={getUserFriendlyErrorMessage(error)}
        />
      ) : null}

      <Card>
        <Flex vertical gap="middle">
          <Space wrap>
            <Input
              allowClear
              prefix={<SearchOutlined />}
              placeholder="Search segments..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              style={{ width: 260 }}
            />
            <Select
              value={matchTypeFilter}
              style={{ width: 150 }}
              onChange={(v) => {
                setMatchTypeFilter(v);
                setPage(1);
              }}
              options={[
                { label: 'All Match Types', value: 'ALL_TYPES' },
                { label: 'ALL (AND)', value: 'ALL' },
                { label: 'ANY (OR)', value: 'ANY' },
              ]}
            />
          </Space>

          <Table
            rowKey="id"
            size="middle"
            loading={isLoading}
            columns={columns}
            dataSource={data?.items || []}
            scroll={{ x: 860 }}
            pagination={{
              current: data?.pagination?.page || page,
              pageSize: data?.pagination?.limit || 20,
              total: data?.pagination?.total || 0,
              onChange: setPage,
            }}
            locale={{
              emptyText: (
                <Empty description="No segments created yet.">
                  {perms.canManageSegments ? (
                    <Button
                      type="primary"
                      icon={<PlusOutlined />}
                      onClick={() => {
                        setEditingSegment(null);
                        setBuilderOpen(true);
                      }}
                    >
                      Create Your First Segment
                    </Button>
                  ) : null}
                </Empty>
              ),
            }}
          />
        </Flex>
      </Card>

      <SegmentBuilderDrawer
        open={builderOpen}
        segment={editingSegment}
        onClose={() => {
          setBuilderOpen(false);
          setEditingSegment(null);
        }}
        onSaved={() => refetch()}
      />

      <SegmentContactsDrawer
        segment={viewingSegment}
        open={Boolean(viewingSegment)}
        onClose={() => setViewingSegment(null)}
      />
    </Flex>
  );
}
