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
} from '@ant-design/icons';
import PageHeader from '@/components/layout/PageHeader';
import {
  useContactLists,
  useContactsList,
  useDeleteContact,
  useTagsList,
} from '@/hooks/useAudience';
import { useAuthStore } from '@/store/useAuthStore';
import { formatDateTime } from '@/utils/formatDate';
import { getUserFriendlyErrorMessage } from '@/utils/handleApiError';
import {
  CONSENT_STATUS_OPTIONS,
  CONTACT_STATUS_OPTIONS,
  extractAudiencePermissions,
} from '../constants/audienceConstants';
import { ConsentStatusTag, ContactStatusTag } from './AudienceStatusTag';
import ContactDetailDrawer from './ContactDetailDrawer';
import ContactFormDrawer from './ContactFormDrawer';
import ImportHistoryDrawer from './ImportHistoryDrawer';
import UniversalImportModal from './UniversalImportModal';

export default function ContactsManager() {
  const { notification } = App.useApp();
  const membership = useAuthStore((state) => state.membership);
  const perms = extractAudiencePermissions(membership);

  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [consentFilter, setConsentFilter] = useState('ALL');
  const [listFilter, setListFilter] = useState('ALL');
  const [tagFilter, setTagFilter] = useState('ALL');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [sortBy, setSortBy] = useState('createdAt');
  const [sortOrder, setSortOrder] = useState('desc');

  const [formOpen, setFormOpen] = useState(false);
  const [editingContact, setEditingContact] = useState(null);
  const [detailContactId, setDetailContactId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const [importOpen, setImportOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const { data, isLoading, isFetching, isError, error, refetch } = useContactsList(
    {
      page,
      limit: pageSize,
      search: debouncedSearch,
      status: statusFilter,
      consentStatus: consentFilter,
      listId: listFilter,
      tagId: tagFilter,
      sortBy,
      sortOrder,
    },
    { enabled: perms.canReadContacts },
  );

  const { data: listsData } = useContactLists(
    { page: 1, limit: 100 },
    { enabled: perms.canReadLists },
  );
  const { data: tagsData } = useTagsList({ enabled: perms.canReadContacts });
  const deleteMutation = useDeleteContact();

  const items = data?.items || [];
  const pagination = data?.pagination || { page: 1, limit: pageSize, total: 0, totalPages: 0 };

  const handleOpenCreate = () => {
    setEditingContact(null);
    setFormOpen(true);
  };

  const handleOpenEdit = (contact) => {
    setDetailContactId(null);
    setEditingContact(contact);
    setFormOpen(true);
  };

  const handleDelete = async (contact) => {
    setDeletingId(contact.id);
    try {
      await deleteMutation.mutateAsync(contact.id);
      notification.success({
        title: 'Contact deleted',
        description: `${contact.email} has been removed.`,
        placement: 'topRight',
      });
    } catch (err) {
      notification.error({
        title: 'Delete failed',
        description: getUserFriendlyErrorMessage(err, 'Could not delete contact.'),
        placement: 'topRight',
      });
    } finally {
      setDeletingId(null);
    }
  };

  const handleTableChange = (pager, _filters, sorter) => {
    if (pager?.current) setPage(pager.current);
    if (pager?.pageSize) setPageSize(pager.pageSize);

    if (sorter && sorter.field) {
      if (sorter.field === 'firstName') {
        setSortBy('name');
        setSortOrder(sorter.order === 'ascend' ? 'asc' : 'desc');
      } else if (sorter.field === 'createdAt') {
        setSortBy('createdAt');
        setSortOrder(sorter.order === 'ascend' ? 'asc' : 'desc');
      }
    }
  };

  const hasActiveFilters =
    Boolean(debouncedSearch) ||
    statusFilter !== 'ALL' ||
    consentFilter !== 'ALL' ||
    listFilter !== 'ALL' ||
    tagFilter !== 'ALL';

  const resetFilters = () => {
    setSearchInput('');
    setDebouncedSearch('');
    setStatusFilter('ALL');
    setConsentFilter('ALL');
    setListFilter('ALL');
    setTagFilter('ALL');
    setPage(1);
  };

  const columns = [
    {
      title: 'Email',
      dataIndex: 'email',
      key: 'email',
      ellipsis: true,
      render: (email, record) => (
        <Button
          type="link"
          style={{ padding: 0, height: 'auto' }}
          onClick={() => setDetailContactId(record.id)}
        >
          {email}
        </Button>
      ),
    },
    {
      title: 'First Name',
      dataIndex: 'firstName',
      key: 'firstName',
      sorter: true,
      sortOrder: sortBy === 'name' ? (sortOrder === 'asc' ? 'ascend' : 'descend') : null,
      render: (val) => val || '—',
    },
    {
      title: 'Last Name',
      dataIndex: 'lastName',
      key: 'lastName',
      render: (val) => val || '—',
    },
    {
      title: 'Company',
      dataIndex: 'company',
      key: 'company',
      ellipsis: true,
      render: (val) => val || '—',
    },
    {
      title: 'Phone',
      dataIndex: 'phone',
      key: 'phone',
      render: (val) => val || '—',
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
    {
      title: 'Created',
      dataIndex: 'createdAt',
      key: 'createdAt',
      sorter: true,
      sortOrder: sortBy === 'createdAt' ? (sortOrder === 'asc' ? 'ascend' : 'descend') : null,
      render: (val) => (
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          {formatDateTime(val, 'YYYY-MM-DD')}
        </Typography.Text>
      ),
    },
    {
      title: 'Actions',
      key: 'actions',
      fixed: 'right',
      width: 128,
      render: (_, record) => (
        <Space size={4}>
          <Tooltip title="View details">
            <Button
              size="small"
              type="text"
              icon={<EyeOutlined />}
              onClick={() => setDetailContactId(record.id)}
              aria-label="View contact details"
            />
          </Tooltip>
          {perms.canUpdateContacts ? (
            <Tooltip title="Edit contact">
              <Button
                size="small"
                type="text"
                icon={<EditOutlined />}
                onClick={() => handleOpenEdit(record)}
                aria-label="Edit contact"
              />
            </Tooltip>
          ) : null}
          {perms.canDeleteContacts ? (
            <Popconfirm
              title="Delete this contact?"
              description={`Soft-delete ${record.email} from your active contacts?`}
              okText="Delete"
              okButtonProps={{ danger: true, loading: deletingId === record.id }}
              onConfirm={() => handleDelete(record)}
            >
              <Tooltip title="Delete contact">
                <Button
                  size="small"
                  type="text"
                  danger
                  icon={<DeleteOutlined />}
                  aria-label="Delete contact"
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
        title="Contacts"
        subtitle="Manage subscribers, track consent status, and organize your audience."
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
            {perms.canImportContacts ? (
              <Button icon={<UploadOutlined />} onClick={() => setImportOpen(true)}>
                Import Contacts
              </Button>
            ) : null}
            {perms.canCreateContacts ? (
              <Button type="primary" icon={<PlusOutlined />} onClick={handleOpenCreate}>
                Add Contact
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
          description="Your role does not have permission to view contacts."
        />
      ) : (
        <Card>
          <Flex vertical gap="middle">
            <Flex align="center" justify="space-between" wrap="wrap" gap="small">
              <Space wrap size="small">
                <Input
                  allowClear
                  prefix={<SearchOutlined />}
                  placeholder="Search email, first or last name..."
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  style={{ width: 260 }}
                />
                <Select
                  value={statusFilter}
                  style={{ width: 150 }}
                  onChange={(val) => {
                    setStatusFilter(val);
                    setPage(1);
                  }}
                  options={[{ label: 'All statuses', value: 'ALL' }, ...CONTACT_STATUS_OPTIONS]}
                />
                <Select
                  value={consentFilter}
                  style={{ width: 160 }}
                  onChange={(val) => {
                    setConsentFilter(val);
                    setPage(1);
                  }}
                  options={[{ label: 'All consent', value: 'ALL' }, ...CONSENT_STATUS_OPTIONS]}
                />
                <Select
                  value={listFilter}
                  style={{ width: 170 }}
                  showSearch
                  optionFilterProp="label"
                  onChange={(val) => {
                    setListFilter(val);
                    setPage(1);
                  }}
                  options={[
                    { label: 'All lists', value: 'ALL' },
                    ...(listsData?.items || []).map((l) => ({ label: l.name, value: l.id })),
                  ]}
                />
                <Select
                  value={tagFilter}
                  style={{ width: 150 }}
                  showSearch
                  optionFilterProp="label"
                  onChange={(val) => {
                    setTagFilter(val);
                    setPage(1);
                  }}
                  options={[
                    { label: 'All tags', value: 'ALL' },
                    ...(tagsData?.items || []).map((t) => ({ label: t.name, value: t.id })),
                  ]}
                />
                {hasActiveFilters ? (
                  <Button type="link" onClick={resetFilters}>
                    Reset filters
                  </Button>
                ) : null}
              </Space>
              <Typography.Text type="secondary">
                {pagination.total} total contact{pagination.total === 1 ? '' : 's'}
              </Typography.Text>
            </Flex>

            {isError ? (
              <Alert
                type="error"
                showIcon
                title="Could not load contacts"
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
                scroll={{ x: 1020 }}
                onChange={handleTableChange}
                pagination={{
                  current: pagination.page,
                  pageSize: pagination.limit,
                  total: pagination.total,
                  showSizeChanger: true,
                  pageSizeOptions: ['10', '20', '50', '100'],
                  showTotal: (total, range) => `${range[0]}-${range[1]} of ${total}`,
                }}
                locale={{
                  emptyText: (
                    <Empty
                      description={
                        hasActiveFilters
                          ? 'No contacts match your current search or filters.'
                          : 'No contacts yet. Add your first contact to start building your audience.'
                      }
                    >
                      {!hasActiveFilters && perms.canCreateContacts ? (
                        <Button type="primary" icon={<PlusOutlined />} onClick={handleOpenCreate}>
                          Add Contact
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

      <ContactFormDrawer
        open={formOpen}
        contact={editingContact}
        onClose={() => {
          setFormOpen(false);
          setEditingContact(null);
        }}
      />

      <ContactDetailDrawer
        open={Boolean(detailContactId)}
        contactId={detailContactId}
        permissions={perms}
        onClose={() => setDetailContactId(null)}
        onEdit={handleOpenEdit}
      />

      <UniversalImportModal
        open={importOpen}
        type="CONTACTS"
        onClose={() => setImportOpen(false)}
      />

      <ImportHistoryDrawer
        open={historyOpen}
        defaultType="CONTACTS"
        onClose={() => setHistoryOpen(false)}
      />
    </Flex>
  );
}
