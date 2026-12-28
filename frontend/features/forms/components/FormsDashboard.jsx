'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Alert,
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
  Tooltip,
  Typography,
  message,
} from 'antd';
import {
  BarChartOutlined,
  CopyOutlined,
  DeleteOutlined,
  EditOutlined,
  InboxOutlined,
  LinkOutlined,
  PauseCircleOutlined,
  PlayCircleOutlined,
  PlusOutlined,
  ReloadOutlined,
  SearchOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import { ROUTES } from '@/constants/routes';
import {
  useArchiveForm,
  useDeleteForm,
  useDuplicateForm,
  useForms,
  usePauseForm,
  usePublishForm,
} from '@/hooks/useForms';
import { FormStatusTag } from './FormStatusTag';

const { Title, Text } = Typography;

export default function FormsDashboard() {
  const router = useRouter();
  const [filters, setFilters] = useState({ page: 1, limit: 10, search: '', status: undefined });

  const formsQuery = useForms({
    page: filters.page,
    limit: filters.limit,
    ...(filters.search ? { search: filters.search } : {}),
    ...(filters.status ? { status: filters.status } : {}),
  });

  const duplicateMutation = useDuplicateForm();
  const publishMutation = usePublishForm();
  const pauseMutation = usePauseForm();
  const archiveMutation = useArchiveForm();
  const deleteMutation = useDeleteForm();

  const handleAction = async (fn, id, successMsg) => {
    try {
      await fn(id);
      message.success(successMsg);
    } catch (err) {
      message.error(err?.response?.data?.message || err?.message || 'Action failed.');
    }
  };

  const copyUrl = async (url) => {
    try {
      await navigator.clipboard.writeText(url);
      message.success('Public form URL copied!');
    } catch {
      message.info(url);
    }
  };

  const columns = [
    {
      title: 'Form',
      dataIndex: 'name',
      key: 'name',
      render: (name, record) => (
        <Space orientation="vertical" size={0}>
          <Button
            type="link"
            style={{ padding: 0, fontWeight: 600 }}
            onClick={() => router.push(ROUTES.FORM_DETAIL(record.id))}
          >
            {name}
          </Button>
          <Text type="secondary" style={{ fontSize: 12 }}>
            Slug: <Text code>{record.publicSlug}</Text>
          </Text>
        </Space>
      ),
    },
    {
      title: 'Status',
      dataIndex: 'status',
      key: 'status',
      width: 120,
      render: (status) => <FormStatusTag status={status} />,
    },
    {
      title: 'Target List',
      key: 'targetList',
      width: 160,
      render: (_, r) => r.targetList?.name || <Text type="secondary">None</Text>,
    },
    {
      title: 'Submissions',
      dataIndex: 'submissionCount',
      key: 'submissionCount',
      width: 120,
      align: 'center',
      render: (count, record) => (
        <Button
          type="link"
          size="small"
          icon={<BarChartOutlined />}
          onClick={() => router.push(ROUTES.FORM_SUBMISSIONS(record.id))}
        >
          {count || 0}
        </Button>
      ),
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
      width: 280,
      render: (_, record) => (
        <Space size={4} wrap>
          <Tooltip title="Edit Form">
            <Button
              size="small"
              icon={<EditOutlined />}
              onClick={() => router.push(ROUTES.FORM_DETAIL(record.id))}
            />
          </Tooltip>
          <Tooltip title="Submissions">
            <Button
              size="small"
              icon={<BarChartOutlined />}
              onClick={() => router.push(ROUTES.FORM_SUBMISSIONS(record.id))}
            />
          </Tooltip>
          {record.status === 'PUBLISHED' && record.hostedUrl ? (
            <Tooltip title="Copy Hosted URL">
              <Button
                size="small"
                icon={<LinkOutlined />}
                onClick={() => copyUrl(record.hostedUrl)}
              />
            </Tooltip>
          ) : null}
          <Tooltip title="Duplicate">
            <Button
              size="small"
              icon={<CopyOutlined />}
              loading={duplicateMutation.isPending}
              onClick={() =>
                handleAction(duplicateMutation.mutateAsync, record.id, 'Form duplicated as draft.')
              }
            />
          </Tooltip>
          {record.status === 'DRAFT' || record.status === 'PAUSED' ? (
            <Tooltip title="Publish">
              <Button
                size="small"
                type="primary"
                icon={<PlayCircleOutlined />}
                loading={publishMutation.isPending}
                onClick={() =>
                  handleAction(publishMutation.mutateAsync, record.id, 'Form published!')
                }
              />
            </Tooltip>
          ) : null}
          {record.status === 'PUBLISHED' ? (
            <Tooltip title="Pause">
              <Button
                size="small"
                icon={<PauseCircleOutlined />}
                loading={pauseMutation.isPending}
                onClick={() =>
                  handleAction(pauseMutation.mutateAsync, record.id, 'Form paused.')
                }
              />
            </Tooltip>
          ) : null}
          {record.status !== 'ARCHIVED' ? (
            <Popconfirm
              title="Archive this form?"
              description="External visitors will no longer be able to submit it."
              onConfirm={() =>
                handleAction(archiveMutation.mutateAsync, record.id, 'Form archived.')
              }
            >
              <Tooltip title="Archive">
                <Button size="small" icon={<InboxOutlined />} />
              </Tooltip>
            </Popconfirm>
          ) : null}
          {record.status !== 'PUBLISHED' ? (
            <Popconfirm
              title="Delete this form?"
              okButtonProps={{ danger: true }}
              onConfirm={() =>
                handleAction(deleteMutation.mutateAsync, record.id, 'Form deleted.')
              }
            >
              <Tooltip title="Delete">
                <Button size="small" danger icon={<DeleteOutlined />} />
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
          <Title level={3} style={{ margin: 0 }}>
            Signup Forms &amp; Landing Pages
          </Title>
          <Text type="secondary">
            Build embeddable lead-capture forms with mandatory email verification and explicit consent tracking.
          </Text>
        </Col>
        <Col>
          <Space>
            <Button icon={<ReloadOutlined />} onClick={() => formsQuery.refetch()}>
              Refresh
            </Button>
            <Button
              type="primary"
              icon={<PlusOutlined />}
              onClick={() => router.push(ROUTES.FORMS_CREATE)}
            >
              Create Form
            </Button>
          </Space>
        </Col>
      </Row>

      <Alert
        type="info"
        showIcon
        title="Mandatory Verification & Consent Separation"
        description="Every public submission runs through MailPulse's email verification policy before entering a contact list, and marketing consent is only recorded as GRANTED when the visitor explicitly checks the consent box."
      />

      <Card>
        <Space orientation="vertical" size={16} style={{ width: '100%' }}>
          <Row gutter={[12, 12]}>
            <Col xs={24} md={12}>
              <Input
                allowClear
                prefix={<SearchOutlined />}
                placeholder="Search form name or slug..."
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
                  { value: 'PAUSED', label: 'Paused' },
                  { value: 'ARCHIVED', label: 'Archived' },
                ]}
              />
            </Col>
          </Row>

          <Table
            rowKey="id"
            loading={formsQuery.isLoading}
            columns={columns}
            dataSource={formsQuery.data?.items || []}
            scroll={{ x: 960 }}
            locale={{
              emptyText: (
                <Empty description="No signup forms yet.">
                  <Button
                    type="primary"
                    icon={<PlusOutlined />}
                    onClick={() => router.push(ROUTES.FORMS_CREATE)}
                  >
                    Create Your First Form
                  </Button>
                </Empty>
              ),
            }}
            pagination={{
              current: formsQuery.data?.pagination?.page || 1,
              pageSize: formsQuery.data?.pagination?.limit || 10,
              total: formsQuery.data?.pagination?.total || 0,
              showSizeChanger: false,
              onChange: (page) => setFilters((prev) => ({ ...prev, page })),
            }}
          />
        </Space>
      </Card>
    </Space>
  );
}
