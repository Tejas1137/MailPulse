'use client';

import { useState } from 'react';
import {
  Alert,
  App,
  Button,
  Card,
  Empty,
  Flex,
  Form,
  Input,
  Modal,
  Popconfirm,
  Select,
  Space,
  Switch,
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
  useCreateCustomField,
  useCustomFieldsList,
  useDeleteCustomField,
  useUpdateCustomField,
} from '@/hooks/useAudience';
import { useAuthStore } from '@/store/useAuthStore';
import { formatDateTime } from '@/utils/formatDate';
import { getUserFriendlyErrorMessage } from '@/utils/handleApiError';
import {
  CUSTOM_FIELD_TYPE_META,
  CUSTOM_FIELD_TYPE_OPTIONS,
  extractAudiencePermissions,
} from '../constants/audienceConstants';
import ImportHistoryDrawer from './ImportHistoryDrawer';
import UniversalImportModal from './UniversalImportModal';

const FIELD_KEY_REGEX = /^[a-z][a-z0-9_]{0,63}$/;

export default function CustomFieldsManager() {
  const { notification } = App.useApp();
  const membership = useAuthStore((state) => state.membership);
  const perms = extractAudiencePermissions(membership);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingField, setEditingField] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const [importOpen, setImportOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [form] = Form.useForm();

  const watchedType = Form.useWatch('fieldType', form);

  const { data, isLoading, isFetching, isError, error, refetch } = useCustomFieldsList({
    enabled: perms.canReadContacts,
  });

  const createMutation = useCreateCustomField();
  const updateMutation = useUpdateCustomField();
  const deleteMutation = useDeleteCustomField();

  const items = data?.items || [];

  const openCreate = () => {
    setEditingField(null);
    form.resetFields();
    form.setFieldsValue({ fieldType: 'TEXT', isRequired: false, options: [] });
    setModalOpen(true);
  };

  const openEdit = (field) => {
    setEditingField(field);
    form.setFieldsValue({
      name: field.name,
      key: field.key,
      fieldType: field.fieldType,
      options: Array.isArray(field.options) ? field.options : [],
      isRequired: Boolean(field.isRequired),
    });
    setModalOpen(true);
  };

  const handleSave = async (values) => {
    try {
      if (editingField) {
        const payload = {
          name: values.name,
          isRequired: Boolean(values.isRequired),
        };
        if (editingField.fieldType === 'DROPDOWN') {
          payload.options = (values.options || []).map((o) => String(o).trim()).filter(Boolean);
        }
        await updateMutation.mutateAsync({ fieldId: editingField.id, payload });
        notification.success({ title: 'Custom field updated', placement: 'topRight' });
      } else {
        await createMutation.mutateAsync({
          name: values.name,
          key: values.key,
          fieldType: values.fieldType,
          options: values.fieldType === 'DROPDOWN' ? values.options : undefined,
          isRequired: Boolean(values.isRequired),
        });
        notification.success({ title: 'Custom field created', placement: 'topRight' });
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

  const handleDelete = async (field) => {
    setDeletingId(field.id);
    try {
      await deleteMutation.mutateAsync(field.id);
      notification.success({ title: 'Custom field deleted', placement: 'topRight' });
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
      title: 'Field Name',
      dataIndex: 'name',
      key: 'name',
    },
    {
      title: 'Key',
      dataIndex: 'key',
      key: 'key',
      render: (key) => <Typography.Text code>{key}</Typography.Text>,
    },
    {
      title: 'Type',
      dataIndex: 'fieldType',
      key: 'fieldType',
      width: 140,
      render: (type) => {
        const meta = CUSTOM_FIELD_TYPE_META[type] || { label: type, color: 'default' };
        return <Tag color={meta.color}>{meta.label}</Tag>;
      },
    },
    {
      title: 'Required',
      dataIndex: 'isRequired',
      key: 'isRequired',
      width: 100,
      render: (req) => (req ? <Tag color="red">Required</Tag> : <Tag>Optional</Tag>),
    },
    {
      title: 'Options',
      dataIndex: 'options',
      key: 'options',
      render: (opts, record) => {
        if (record.fieldType !== 'DROPDOWN') return '—';
        if (!Array.isArray(opts) || opts.length === 0) return '—';
        return (
          <Space size={4} wrap>
            {opts.slice(0, 4).map((opt) => (
              <Tag key={opt}>{opt}</Tag>
            ))}
            {opts.length > 4 ? <Tag>+{opts.length - 4}</Tag> : null}
          </Space>
        );
      },
    },
    {
      title: 'Updated',
      dataIndex: 'updatedAt',
      key: 'updatedAt',
      width: 130,
      render: (val) => (
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          {formatDateTime(val, 'YYYY-MM-DD')}
        </Typography.Text>
      ),
    },
    ...(perms.canManageCustomFields
      ? [
          {
            title: 'Actions',
            key: 'actions',
            width: 100,
            render: (_, record) => (
              <Space size={4}>
                <Tooltip title="Edit field">
                  <Button
                    size="small"
                    type="text"
                    icon={<EditOutlined />}
                    onClick={() => openEdit(record)}
                    aria-label="Edit custom field"
                  />
                </Tooltip>
                <Popconfirm
                  title="Delete this custom field?"
                  description="New contacts will no longer be validated against this definition."
                  okText="Delete"
                  okButtonProps={{ danger: true, loading: deletingId === record.id }}
                  onConfirm={() => handleDelete(record)}
                >
                  <Tooltip title="Delete field">
                    <Button
                      size="small"
                      type="text"
                      danger
                      icon={<DeleteOutlined />}
                      aria-label="Delete custom field"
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
        title="Custom Fields"
        subtitle="Define structured attributes for your contacts and future segmentation."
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
            {perms.canManageCustomFields ? (
              <Button icon={<UploadOutlined />} onClick={() => setImportOpen(true)}>
                Import Fields
              </Button>
            ) : null}
            {perms.canManageCustomFields ? (
              <Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>
                Create Field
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
          description="Your role does not have permission to view custom fields."
        />
      ) : (
        <Card>
          {isError ? (
            <Alert
              type="error"
              showIcon
              title="Could not load custom fields"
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
              scroll={{ x: 820 }}
              locale={{
                emptyText: (
                  <Empty description="No custom fields defined yet. Add fields like Plan Tier, Renewal Date, or Region.">
                    {perms.canManageCustomFields ? (
                      <Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>
                        Create Field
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
        title={editingField ? 'Edit Custom Field' : 'Create Custom Field'}
        onCancel={() => setModalOpen(false)}
        onOk={() => form.submit()}
        okText={editingField ? 'Save Changes' : 'Create Field'}
        confirmLoading={createMutation.isPending || updateMutation.isPending}
        destroyOnHidden
      >
        <Form form={form} layout="vertical" onFinish={handleSave}>
          <Form.Item
            name="name"
            label="Display Name"
            rules={[
              { required: true, message: 'Field name is required.' },
              { max: 100 },
            ]}
          >
            <Input placeholder="e.g. Plan Tier" />
          </Form.Item>

          <Form.Item
            name="key"
            label="Field Key"
            tooltip="Unique snake_case identifier used by API and personalization (cannot be changed later)."
            rules={[
              { required: true, message: 'Field key is required.' },
              {
                pattern: FIELD_KEY_REGEX,
                message: 'Start with a lowercase letter; use only lowercase letters, numbers, and underscores.',
              },
            ]}
          >
            <Input disabled={Boolean(editingField)} placeholder="e.g. plan_tier" />
          </Form.Item>

          <Form.Item
            name="fieldType"
            label="Field Type"
            rules={[{ required: true }]}
          >
            <Select
              disabled={Boolean(editingField)}
              options={CUSTOM_FIELD_TYPE_OPTIONS.map((o) => ({ label: o.label, value: o.value }))}
            />
          </Form.Item>

          {(editingField ? editingField.fieldType : watchedType) === 'DROPDOWN' ? (
            <Form.Item
              name="options"
              label="Dropdown Options"
              tooltip="Type an option and press Enter."
              rules={[
                {
                  validator(_, value) {
                    const cleaned = Array.isArray(value)
                      ? value.map((v) => String(v).trim()).filter(Boolean)
                      : [];
                    if (cleaned.length === 0) {
                      return Promise.reject(new Error('Add at least one dropdown option.'));
                    }
                    return Promise.resolve();
                  },
                },
              ]}
            >
              <Select
                mode="tags"
                tokenSeparators={[',']}
                placeholder="Type option and press Enter (e.g. free, pro, enterprise)"
              />
            </Form.Item>
          ) : null}

          <Form.Item name="isRequired" label="Required for new contacts" valuePropName="checked">
            <Switch checkedChildren="Yes" unCheckedChildren="No" />
          </Form.Item>
        </Form>
      </Modal>

      <UniversalImportModal
        open={importOpen}
        type="CUSTOM_FIELDS"
        onClose={() => setImportOpen(false)}
      />

      <ImportHistoryDrawer
        open={historyOpen}
        defaultType="CUSTOM_FIELDS"
        onClose={() => setHistoryOpen(false)}
      />
    </Flex>
  );
}
