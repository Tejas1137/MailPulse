'use client';

import { useEffect, useState } from 'react';
import {
  Alert,
  App,
  Button,
  Card,
  Divider,
  Drawer,
  Empty,
  Flex,
  Form,
  Input,
  Modal,
  Popconfirm,
  Select,
  Space,
  Table,
  Tag,
  Tooltip,
  Typography,
} from 'antd';
import {
  DeleteOutlined,
  EditOutlined,
  EyeOutlined,
  HistoryOutlined,
  PlusOutlined,
  ReloadOutlined,
  SearchOutlined,
  UploadOutlined,
  UserAddOutlined,
} from '@ant-design/icons';
import PageHeader from '@/components/layout/PageHeader';
import {
  useAssignContactsToList,
  useContactListDetail,
  useContactLists,
  useContactsList,
  useCreateContactList,
  useDeleteContactList,
  useRemoveContactFromList,
  useUpdateContactList,
} from '@/hooks/useAudience';
import { useAuthStore } from '@/store/useAuthStore';
import { formatDateTime } from '@/utils/formatDate';
import { getUserFriendlyErrorMessage } from '@/utils/handleApiError';
import { extractAudiencePermissions } from '../constants/audienceConstants';
import { ConsentStatusTag, ContactStatusTag } from './AudienceStatusTag';
import ImportHistoryDrawer from './ImportHistoryDrawer';
import UniversalImportModal from './UniversalImportModal';

function ListMembersDrawer({ open, listId, permissions, onClose }) {
  const { notification } = App.useApp();
  const [membersPage, setMembersPage] = useState(1);
  const [contactSearch, setContactSearch] = useState('');
  const [debouncedContactSearch, setDebouncedContactSearch] = useState('');
  const [selectedContactIds, setSelectedContactIds] = useState([]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedContactSearch(contactSearch.trim());
    }, 300);
    return () => clearTimeout(timer);
  }, [contactSearch]);

  useEffect(() => {
    if (open) {
      setMembersPage(1);
      setSelectedContactIds([]);
      setContactSearch('');
    }
  }, [open, listId]);

  const { data: listDetail } = useContactListDetail(listId, {
    enabled: open && Boolean(listId),
  });

  const {
    data: membersData,
    isLoading: membersLoading,
    isFetching: membersFetching,
    refetch: refetchMembers,
  } = useContactsList(
    { page: membersPage, limit: 10, listId },
    { enabled: open && Boolean(listId) },
  );

  const { data: candidateData, isFetching: candidatesLoading } = useContactsList(
    { page: 1, limit: 20, search: debouncedContactSearch },
    { enabled: open && Boolean(permissions?.canManageLists) },
  );

  const assignMutation = useAssignContactsToList();
  const removeMutation = useRemoveContactFromList();

  const members = membersData?.items || [];
  const membersPagination = membersData?.pagination || { page: 1, limit: 10, total: 0 };
  const memberIds = new Set(members.map((m) => m.id));

  const candidateOptions = (candidateData?.items || [])
    .filter((c) => !memberIds.has(c.id))
    .map((c) => ({
      value: c.id,
      label: [c.firstName, c.lastName].filter(Boolean).length
        ? `${[c.firstName, c.lastName].filter(Boolean).join(' ')} (${c.email})`
        : c.email,
    }));

  const handleAssign = async () => {
    if (!selectedContactIds.length || !listId) return;
    try {
      const res = await assignMutation.mutateAsync({ listId, contactIds: selectedContactIds });
      setSelectedContactIds([]);
      refetchMembers();
      if (Array.isArray(res?.warnings) && res.warnings.length > 0) {
        notification.warning({
          title: `Contacts added (${res.warnings.length} Catch-All warning)`,
          description: res.warnings[0].message,
          placement: 'topRight',
        });
      } else {
        notification.success({
          title: 'Contacts added to list',
          placement: 'topRight',
        });
      }
    } catch (err) {
      notification.error({
        title: 'Failed to add contacts',
        description: getUserFriendlyErrorMessage(err),
        placement: 'topRight',
      });
    }
  };

  const handleRemove = async (contactId) => {
    try {
      await removeMutation.mutateAsync({ listId, contactId });
      refetchMembers();
      notification.success({
        title: 'Contact removed from list',
        placement: 'topRight',
      });
    } catch (err) {
      notification.error({
        title: 'Failed to remove contact',
        description: getUserFriendlyErrorMessage(err),
        placement: 'topRight',
      });
    }
  };

  const memberColumns = [
    {
      title: 'Email',
      dataIndex: 'email',
      key: 'email',
      ellipsis: true,
    },
    {
      title: 'Name',
      key: 'name',
      render: (_, r) => [r.firstName, r.lastName].filter(Boolean).join(' ') || '—',
    },
    {
      title: 'Status',
      dataIndex: 'status',
      key: 'status',
      render: (status) => <ContactStatusTag status={status} />,
    },
    {
      title: 'Consent',
      dataIndex: 'consentStatus',
      key: 'consentStatus',
      render: (status) => <ConsentStatusTag status={status} />,
    },
    ...(permissions?.canManageLists
      ? [
          {
            title: 'Action',
            key: 'action',
            width: 80,
            render: (_, record) => (
              <Popconfirm
                title="Remove from list?"
                okText="Remove"
                onConfirm={() => handleRemove(record.id)}
              >
                <Button size="small" type="link" danger>
                  Remove
                </Button>
              </Popconfirm>
            ),
          },
        ]
      : []),
  ];

  return (
    <Drawer
      open={open}
      title={listDetail?.name || 'Contact List'}
      size={680}
      onClose={onClose}
      destroyOnHidden
    >
      <Flex vertical gap="middle">
        {listDetail?.description ? (
          <Typography.Text type="secondary">{listDetail.description}</Typography.Text>
        ) : null}
        <Space>
          <Tag color="geekblue">{listDetail?.contactCount ?? membersPagination.total} contacts</Tag>
        </Space>

        {permissions?.canManageLists ? (
          <>
            <Divider style={{ margin: '4px 0' }} />
            <Flex vertical gap="small">
              <Typography.Text strong>
                <UserAddOutlined /> Add Contacts to List
              </Typography.Text>
              <Flex gap="small">
                <Select
                  mode="multiple"
                  style={{ flex: 1 }}
                  placeholder="Search and select contacts to add..."
                  value={selectedContactIds}
                  onChange={setSelectedContactIds}
                  onSearch={setContactSearch}
                  filterOption={false}
                  loading={candidatesLoading}
                  options={candidateOptions}
                  maxTagCount="responsive"
                />
                <Button
                  type="primary"
                  disabled={selectedContactIds.length === 0}
                  loading={assignMutation.isPending}
                  onClick={handleAssign}
                >
                  Add
                </Button>
              </Flex>
            </Flex>
          </>
        ) : null}

        <Divider style={{ margin: '4px 0' }} />

        <Table
          rowKey="id"
          size="small"
          columns={memberColumns}
          dataSource={members}
          loading={membersLoading || membersFetching}
          pagination={{
            current: membersPagination.page,
            pageSize: membersPagination.limit,
            total: membersPagination.total,
            onChange: (nextPage) => setMembersPage(nextPage),
          }}
          locale={{
            emptyText: <Empty description="No contacts in this list yet." />,
          }}
        />
      </Flex>
    </Drawer>
  );
}

export default function ContactListsManager() {
  const { notification } = App.useApp();
  const membership = useAuthStore((state) => state.membership);
  const perms = extractAudiencePermissions(membership);

  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingList, setEditingList] = useState(null);
  const [activeListId, setActiveListId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const [importOpen, setImportOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [form] = Form.useForm();

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const { data, isLoading, isFetching, isError, error, refetch } = useContactLists(
    { page, limit: pageSize, search: debouncedSearch },
    { enabled: perms.canReadLists },
  );

  const createMutation = useCreateContactList();
  const updateMutation = useUpdateContactList();
  const deleteMutation = useDeleteContactList();

  const items = data?.items || [];
  const pagination = data?.pagination || { page: 1, limit: pageSize, total: 0 };

  const openCreate = () => {
    setEditingList(null);
    form.resetFields();
    setModalOpen(true);
  };

  const openEdit = (list) => {
    setEditingList(list);
    form.setFieldsValue({
      name: list.name,
      description: list.description || '',
    });
    setModalOpen(true);
  };

  const handleSave = async (values) => {
    try {
      if (editingList) {
        await updateMutation.mutateAsync({ listId: editingList.id, payload: values });
        notification.success({ title: 'Contact list updated', placement: 'topRight' });
      } else {
        await createMutation.mutateAsync(values);
        notification.success({ title: 'Contact list created', placement: 'topRight' });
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

  const handleDelete = async (list) => {
    setDeletingId(list.id);
    try {
      await deleteMutation.mutateAsync(list.id);
      notification.success({ title: 'Contact list deleted', placement: 'topRight' });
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
      title: 'List Name',
      dataIndex: 'name',
      key: 'name',
      render: (name, record) => (
        <Button
          type="link"
          style={{ padding: 0, height: 'auto' }}
          onClick={() => setActiveListId(record.id)}
        >
          {name}
        </Button>
      ),
    },
    {
      title: 'Description',
      dataIndex: 'description',
      key: 'description',
      ellipsis: true,
      render: (val) => val || '—',
    },
    {
      title: 'Contacts',
      dataIndex: 'contactCount',
      key: 'contactCount',
      width: 120,
      render: (count) => <Tag color="geekblue">{count ?? 0}</Tag>,
    },
    {
      title: 'Created',
      dataIndex: 'createdAt',
      key: 'createdAt',
      width: 140,
      render: (val) => (
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          {formatDateTime(val, 'YYYY-MM-DD')}
        </Typography.Text>
      ),
    },
    {
      title: 'Actions',
      key: 'actions',
      width: 128,
      render: (_, record) => (
        <Space size={4}>
          <Tooltip title="View contacts">
            <Button
              size="small"
              type="text"
              icon={<EyeOutlined />}
              onClick={() => setActiveListId(record.id)}
              aria-label="View list contacts"
            />
          </Tooltip>
          {perms.canManageLists ? (
            <>
              <Tooltip title="Edit list">
                <Button
                  size="small"
                  type="text"
                  icon={<EditOutlined />}
                  onClick={() => openEdit(record)}
                  aria-label="Edit list"
                />
              </Tooltip>
              <Popconfirm
                title="Delete this contact list?"
                description="Contacts themselves will NOT be deleted."
                okText="Delete"
                okButtonProps={{ danger: true, loading: deletingId === record.id }}
                onConfirm={() => handleDelete(record)}
              >
                <Tooltip title="Delete list">
                  <Button
                    size="small"
                    type="text"
                    danger
                    icon={<DeleteOutlined />}
                    aria-label="Delete list"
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
        title="Contact Lists"
        subtitle="Organize subscribers into reusable lists and manage memberships."
        extra={
          <Space wrap>
            <Button
              icon={<ReloadOutlined />}
              loading={isFetching && !isLoading}
              onClick={() => refetch()}
            >
              Refresh
            </Button>
            {perms.canReadLists ? (
              <Button icon={<HistoryOutlined />} onClick={() => setHistoryOpen(true)}>
                Import History
              </Button>
            ) : null}
            {perms.canManageLists ? (
              <Button icon={<UploadOutlined />} onClick={() => setImportOpen(true)}>
                Import Members
              </Button>
            ) : null}
            {perms.canManageLists ? (
              <Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>
                Create List
              </Button>
            ) : null}
          </Space>
        }
      />

      {!perms.canReadLists ? (
        <Alert
          type="warning"
          showIcon
          title="Insufficient permissions"
          description="Your role does not have permission to view contact lists."
        />
      ) : (
        <Card>
          <Flex vertical gap="middle">
            <Flex align="center" justify="space-between" wrap="wrap" gap="small">
              <Input
                allowClear
                prefix={<SearchOutlined />}
                placeholder="Search contact lists..."
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                style={{ width: 260 }}
              />
              <Typography.Text type="secondary">
                {pagination.total} total list{pagination.total === 1 ? '' : 's'}
              </Typography.Text>
            </Flex>

            {isError ? (
              <Alert
                type="error"
                showIcon
                title="Could not load contact lists"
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
                pagination={{
                  current: pagination.page,
                  pageSize: pagination.limit,
                  total: pagination.total,
                  showSizeChanger: true,
                  onChange: (p, ps) => {
                    setPage(p);
                    setPageSize(ps);
                  },
                }}
                locale={{
                  emptyText: (
                    <Empty description="No contact lists yet. Create a list to organize your audience.">
                      {perms.canManageLists ? (
                        <Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>
                          Create List
                        </Button>
                      ) : null}
                    </Empty>
                  ),
                }}
              />
            )}
          </Flex>
        </Card>
      )}

      <Modal
        open={modalOpen}
        title={editingList ? 'Edit Contact List' : 'Create Contact List'}
        onCancel={() => setModalOpen(false)}
        onOk={() => form.submit()}
        okText={editingList ? 'Save Changes' : 'Create List'}
        confirmLoading={createMutation.isPending || updateMutation.isPending}
        destroyOnHidden
      >
        <Form form={form} layout="vertical" onFinish={handleSave}>
          <Form.Item
            name="name"
            label="List Name"
            rules={[
              { required: true, message: 'List name is required.' },
              { max: 120, message: 'List name must be 120 characters or fewer.' },
            ]}
          >
            <Input placeholder="e.g. Monthly Newsletter Subscribers" />
          </Form.Item>
          <Form.Item name="description" label="Description" rules={[{ max: 500 }]}>
            <Input.TextArea rows={3} placeholder="Optional description of who belongs in this list" />
          </Form.Item>
        </Form>
      </Modal>

      <ListMembersDrawer
        open={Boolean(activeListId)}
        listId={activeListId}
        permissions={perms}
        onClose={() => setActiveListId(null)}
      />

      <UniversalImportModal
        open={importOpen}
        type="LIST_MEMBERS"
        defaultTargetId={activeListId}
        onClose={() => setImportOpen(false)}
      />

      <ImportHistoryDrawer
        open={historyOpen}
        defaultType="LIST_MEMBERS"
        onClose={() => setHistoryOpen(false)}
      />
    </Flex>
  );
}
