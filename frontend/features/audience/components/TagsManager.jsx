'use client';

import { useState } from 'react';
import {
  Alert,
  App,
  Button,
  Card,
  ColorPicker,
  Empty,
  Flex,
  Form,
  Input,
  Modal,
  Popconfirm,
  Space,
  Table,
  Tag,
  Tooltip,
  Typography,
} from 'antd';
import {
  DeleteOutlined,
  EditOutlined,
  HistoryOutlined,
  PlusOutlined,
  ReloadOutlined,
  UploadOutlined,
} from '@ant-design/icons';
import PageHeader from '@/components/layout/PageHeader';
import {
  useCreateTag,
  useDeleteTag,
  useTagsList,
  useUpdateTag,
} from '@/hooks/useAudience';
import { useAuthStore } from '@/store/useAuthStore';
import { formatDateTime } from '@/utils/formatDate';
import { getUserFriendlyErrorMessage } from '@/utils/handleApiError';
import { extractAudiencePermissions, TAG_COLOR_PRESETS } from '../constants/audienceConstants';
import ImportHistoryDrawer from './ImportHistoryDrawer';
import UniversalImportModal from './UniversalImportModal';

function normalizeHex(color, fallback = '#4F46E5') {
  if (!color) return fallback;
  if (typeof color === 'string') return /^#[0-9a-fA-F]{6}$/.test(color) ? color : fallback;
  if (typeof color.toHexString === 'function') {
    const hex = color.toHexString();
    return /^#[0-9a-fA-F]{6}$/.test(hex) ? hex : fallback;
  }
  return fallback;
}

export default function TagsManager() {
  const { notification } = App.useApp();
  const membership = useAuthStore((state) => state.membership);
  const perms = extractAudiencePermissions(membership);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingTag, setEditingTag] = useState(null);
  const [colorValue, setColorValue] = useState('#4F46E5');
  const [deletingId, setDeletingId] = useState(null);
  const [importOpen, setImportOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [form] = Form.useForm();

  const { data, isLoading, isFetching, isError, error, refetch } = useTagsList({
    enabled: perms.canReadContacts,
  });

  const createMutation = useCreateTag();
  const updateMutation = useUpdateTag();
  const deleteMutation = useDeleteTag();

  const items = data?.items || [];

  const openCreate = () => {
    setEditingTag(null);
    setColorValue('#4F46E5');
    form.resetFields();
    form.setFieldsValue({ name: '', color: '#4F46E5' });
    setModalOpen(true);
  };

  const openEdit = (tag) => {
    setEditingTag(tag);
    const hex = normalizeHex(tag.color);
    setColorValue(hex);
    form.setFieldsValue({ name: tag.name, color: hex });
    setModalOpen(true);
  };

  const handleSave = async (values) => {
    const payload = {
      name: values.name,
      color: normalizeHex(colorValue),
    };

    try {
      if (editingTag) {
        await updateMutation.mutateAsync({ tagId: editingTag.id, payload });
        notification.success({ title: 'Tag updated', placement: 'topRight' });
      } else {
        await createMutation.mutateAsync(payload);
        notification.success({ title: 'Tag created', placement: 'topRight' });
      }
      setModalOpen(false);
      form.resetFields();
    } catch (err) {
      notification.error({
        title: 'Save failed',
        description: getUserFriendlyErrorMessage(err),
        placement: 'topRight',
      });
    }
  };

  const handleDelete = async (tag) => {
    setDeletingId(tag.id);
    try {
      await deleteMutation.mutateAsync(tag.id);
      notification.success({ title: 'Tag deleted', placement: 'topRight' });
    } catch (err) {
      notification.error({
        title: 'Delete failed',
        description: getUserFriendlyErrorMessage(err),
        placement: 'topRight',
      });
    } finally {
      setDeletingId(null);
    }
  };

  const columns = [
    {
      title: 'Tag',
      dataIndex: 'name',
      key: 'name',
      render: (name, record) => <Tag color={record.color || '#4F46E5'}>{name}</Tag>,
    },
    {
      title: 'Color',
      dataIndex: 'color',
      key: 'color',
      width: 140,
      render: (color) => <Typography.Text code>{color || '#4F46E5'}</Typography.Text>,
    },
    {
      title: 'Contacts',
      dataIndex: 'contactCount',
      key: 'contactCount',
      width: 120,
      render: (count) => count ?? 0,
    },
    {
      title: 'Updated',
      dataIndex: 'updatedAt',
      key: 'updatedAt',
      width: 150,
      render: (val) => (
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          {formatDateTime(val, 'YYYY-MM-DD')}
        </Typography.Text>
      ),
    },
    ...(perms.canManageTags
      ? [
          {
            title: 'Actions',
            key: 'actions',
            width: 100,
            render: (_, record) => (
              <Space size={4}>
                <Tooltip title="Edit tag">
                  <Button
                    size="small"
                    type="text"
                    icon={<EditOutlined />}
                    onClick={() => openEdit(record)}
                    aria-label="Edit tag"
                  />
                </Tooltip>
                <Popconfirm
                  title="Delete this tag?"
                  description="It will be unassigned from all contacts."
                  okText="Delete"
                  okButtonProps={{ danger: true, loading: deletingId === record.id }}
                  onConfirm={() => handleDelete(record)}
                >
                  <Tooltip title="Delete tag">
                    <Button
                      size="small"
                      type="text"
                      danger
                      icon={<DeleteOutlined />}
                      aria-label="Delete tag"
                    />
                  </Tooltip>
                </Popconfirm>
              </Space>
            ),
          },
        ]
      : []),
  ];

  return (
    <Flex vertical gap="large">
      <PageHeader
        title="Tags"
        subtitle="Create color-coded labels to categorize and filter your contacts."
        extra={
          <Space wrap>
            <Button
              icon={<ReloadOutlined />}
              loading={isFetching && !isLoading}
              onClick={() => refetch()}
            >
              Refresh
            </Button>
            {perms.canReadContacts ? (
              <Button icon={<HistoryOutlined />} onClick={() => setHistoryOpen(true)}>
                Import History
              </Button>
            ) : null}
            {perms.canManageTags ? (
              <Button icon={<UploadOutlined />} onClick={() => setImportOpen(true)}>
                Import Assignments
              </Button>
            ) : null}
            {perms.canManageTags ? (
              <Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>
                Create Tag
              </Button>
            ) : null}
          </Space>
        }
      />

      {!perms.canReadContacts ? (
        <Alert
          type="warning"
          showIcon
          title="Insufficient permissions"
          description="Your role does not have permission to view tags."
        />
      ) : (
        <Card>
          {isError ? (
            <Alert
              type="error"
              showIcon
              title="Could not load tags"
              description={getUserFriendlyErrorMessage(error)}
              action={
                <Button size="small" danger onClick={() => refetch()}>
                  Retry
                </Button>
              }
            />
          ) : (
            <Table
              rowKey="id"
              columns={columns}
              dataSource={items}
              loading={isLoading || isFetching}
              pagination={{ pageSize: 20, showSizeChanger: false }}
              locale={{
                emptyText: (
                  <Empty description="No tags created yet. Add your first tag to start organizing contacts.">
                    {perms.canManageTags ? (
                      <Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>
                        Create Tag
                      </Button>
                    ) : null}
                  </Empty>
                ),
              }}
            />
          )}
        </Card>
      )}

      <Modal
        open={modalOpen}
        title={editingTag ? 'Edit Tag' : 'Create Tag'}
        onCancel={() => setModalOpen(false)}
        onOk={() => form.submit()}
        okText={editingTag ? 'Save Changes' : 'Create Tag'}
        confirmLoading={createMutation.isPending || updateMutation.isPending}
        destroyOnHidden
      >
        <Form form={form} layout="vertical" onFinish={handleSave}>
          <Form.Item
            name="name"
            label="Tag Name"
            rules={[
              { required: true, message: 'Tag name is required.' },
              { max: 60, message: 'Tag name must be 60 characters or fewer.' },
            ]}
          >
            <Input placeholder="e.g. VIP Customer" />
          </Form.Item>

          <Form.Item label="Tag Color">
            <Flex align="center" gap="small" wrap="wrap">
              <ColorPicker
                value={colorValue}
                presets={[{ label: 'Recommended', colors: TAG_COLOR_PRESETS }]}
                onChange={(val) => setColorValue(normalizeHex(val))}
              />
              <Typography.Text code>{colorValue}</Typography.Text>
              <Tag color={colorValue}>{Form.useWatch('name', form) || 'Preview'}</Tag>
            </Flex>
          </Form.Item>
        </Form>
      </Modal>

      <UniversalImportModal
        open={importOpen}
        type="TAG_ASSIGNMENTS"
        onClose={() => setImportOpen(false)}
      />

      <ImportHistoryDrawer
        open={historyOpen}
        defaultType="TAG_ASSIGNMENTS"
        onClose={() => setHistoryOpen(false)}
      />
    </Flex>
  );
}
