'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Button,
  Card,
  Col,
  Empty,
  Input,
  Popconfirm,
  Row,
  Select,
  Space,
  Table,
  Tag,
  Tooltip,
  Typography,
  message,
} from 'antd';
import {
  BarChartOutlined,
  CopyOutlined,
  EditOutlined,
  EyeInvisibleOutlined,
  InboxOutlined,
  LinkOutlined,
  PlayCircleOutlined,
  PlusOutlined,
  ReloadOutlined,
  SearchOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import { ROUTES } from '@/constants/routes';
import {
  useArchiveLandingPage,
  useDuplicateLandingPage,
  useLandingPages,
  usePublishLandingPage,
  useUnpublishLandingPage,
} from '@/hooks/useLandingPages';

const { Title, Text } = Typography;

const STATUS_MAP = {
  DRAFT: { color: 'default', label: 'Draft' },
  PUBLISHED: { color: 'success', label: 'Published' },
  UNPUBLISHED: { color: 'warning', label: 'Unpublished' },
  ARCHIVED: { color: 'default', label: 'Archived' },
};

export function LandingPageStatusTag({ status }) {
  const cfg = STATUS_MAP[status] || { color: 'default', label: status || 'Unknown' };
  return <Tag color={cfg.color}>{cfg.label}</Tag>;
}

export default function LandingPagesDashboard() {
  const router = useRouter();
  const [filters, setFilters] = useState({ page: 1, limit: 10, search: '', status: undefined });

  const listQuery = useLandingPages({
    page: filters.page,
    limit: filters.limit,
    ...(filters.search ? { search: filters.search } : {}),
    ...(filters.status ? { status: filters.status } : {}),
  });

  const duplicateMutation = useDuplicateLandingPage();
  const publishMutation = usePublishLandingPage();
  const unpublishMutation = useUnpublishLandingPage();
  const archiveMutation = useArchiveLandingPage();

  const handleAction = async (fn, id, msg) => {
    try {
      await fn(id);
      message.success(msg);
    } catch (err) {
      message.error(err?.response?.data?.message || err?.message || 'Action failed.');
    }
  };

  const columns = [
    {
      title: 'Landing Page',
      dataIndex: 'name',
      key: 'name',
      render: (name, r) => (
        <Space orientation="vertical" size={0}>
          <Button
            type="link"
            style={{ padding: 0, fontWeight: 600 }}
            onClick={() => router.push(ROUTES.LANDING_PAGE_DETAIL(r.id))}
          >
            {name}
          </Button>
          <Text type="secondary" style={{ fontSize: 12 }}>
            Slug: <Text code>{r.publicSlug}</Text>
          </Text>
        </Space>
      ),
    },
    {
      title: 'Status',
      dataIndex: 'status',
      key: 'status',
      width: 130,
      render: (st) => <LandingPageStatusTag status={st} />,
    },
    {
      title: 'Published Ver.',
      dataIndex: 'publishedVersion',
      key: 'publishedVersion',
      width: 120,
      align: 'center',
      render: (v) => (v ? <Tag color="blue">v{v}</Tag> : '—'),
    },
    {
      title: 'Updated',
      dataIndex: 'updatedAt',
      key: 'updatedAt',
      width: 150,
      render: (dt) => dayjs(dt).format('YYYY-MM-DD HH:mm'),
    },
    {
      title: 'Actions',
      key: 'actions',
      width: 260,
      render: (_, r) => (
        <Space size={4} wrap>
          <Tooltip title="Open Builder">
            <Button size="small" icon={<EditOutlined />} onClick={() => router.push(ROUTES.LANDING_PAGE_DETAIL(r.id))} />
          </Tooltip>
          <Tooltip title="Analytics">
            <Button size="small" icon={<BarChartOutlined />} onClick={() => router.push(ROUTES.LANDING_PAGE_ANALYTICS(r.id))} />
          </Tooltip>
          {r.status === 'PUBLISHED' && r.hostedUrl ? (
            <Tooltip title="Copy Public URL">
              <Button
                size="small"
                icon={<LinkOutlined />}
                onClick={async () => {
                  await navigator.clipboard.writeText(r.hostedUrl).catch(() => null);
                  message.success('Public URL copied!');
                }}
              />
            </Tooltip>
          ) : null}
          <Tooltip title="Duplicate">
            <Button
              size="small"
              icon={<CopyOutlined />}
              onClick={() => handleAction(duplicateMutation.mutateAsync, r.id, 'Landing page duplicated.')}
            />
          </Tooltip>
          {r.status !== 'PUBLISHED' && r.status !== 'ARCHIVED' ? (
            <Tooltip title="Publish">
              <Button
                size="small"
                type="primary"
                icon={<PlayCircleOutlined />}
                onClick={() => handleAction(publishMutation.mutateAsync, r.id, 'Landing page published!')}
              />
            </Tooltip>
          ) : null}
          {r.status === 'PUBLISHED' ? (
            <Tooltip title="Unpublish">
              <Button
                size="small"
                icon={<EyeInvisibleOutlined />}
                onClick={() => handleAction(unpublishMutation.mutateAsync, r.id, 'Landing page unpublished.')}
              />
            </Tooltip>
          ) : null}
          {r.status !== 'ARCHIVED' ? (
            <Popconfirm
              title="Archive this landing page?"
              onConfirm={() => handleAction(archiveMutation.mutateAsync, r.id, 'Landing page archived.')}
            >
              <Tooltip title="Archive">
                <Button size="small" icon={<InboxOutlined />} />
              </Tooltip>
            </Popconfirm>
          ) : null}
        </Space>
      ),
    },
  ];

  return (
    <Space orientation="vertical" size={20} style={{ width: '100%' }}>
      <Row justify="space-between" align="middle" gutter={[16, 16]}>
        <Col>
          <Title level={3} style={{ margin: 0 }}>Landing Pages</Title>
          <Text type="secondary">
            Publish responsive campaign pages with embedded signup forms, SEO metadata, and real analytics.
          </Text>
        </Col>
        <Col>
          <Space>
            <Button icon={<ReloadOutlined />} onClick={() => listQuery.refetch()}>Refresh</Button>
            <Button type="primary" icon={<PlusOutlined />} onClick={() => router.push(ROUTES.LANDING_PAGES_CREATE)}>
              Create Landing Page
            </Button>
          </Space>
        </Col>
      </Row>

      <Card>
        <Space orientation="vertical" size={16} style={{ width: '100%' }}>
          <Row gutter={[12, 12]}>
            <Col xs={24} md={12}>
              <Input
                allowClear
                prefix={<SearchOutlined />}
                placeholder="Search landing page name or slug..."
                value={filters.search}
                onChange={(e) => setFilters((prev) => ({ ...prev, search: e.target.value, page: 1 }))}
              />
            </Col>
            <Col xs={24} md={6}>
              <Select
                allowClear
                style={{ width: '100%' }}
                placeholder="Filter by status"
                value={filters.status}
                onChange={(val) => setFilters((prev) => ({ ...prev, status: val, page: 1 }))}
                options={[
                  { value: 'DRAFT', label: 'Draft' },
                  { value: 'PUBLISHED', label: 'Published' },
                  { value: 'UNPUBLISHED', label: 'Unpublished' },
                  { value: 'ARCHIVED', label: 'Archived' },
                ]}
              />
            </Col>
          </Row>

          <Table
            rowKey="id"
            loading={listQuery.isLoading}
            columns={columns}
            dataSource={listQuery.data?.items || []}
            scroll={{ x: 860 }}
            locale={{
              emptyText: (
                <Empty description="No landing pages yet.">
                  <Button type="primary" icon={<PlusOutlined />} onClick={() => router.push(ROUTES.LANDING_PAGES_CREATE)}>
                    Create Your First Landing Page
                  </Button>
                </Empty>
              ),
            }}
            pagination={{
              current: listQuery.data?.pagination?.page || 1,
              pageSize: listQuery.data?.pagination?.limit || 10,
              total: listQuery.data?.pagination?.total || 0,
              showSizeChanger: false,
              onChange: (page) => setFilters((prev) => ({ ...prev, page })),
            }}
          />
        </Space>
      </Card>
    </Space>
  );
}
