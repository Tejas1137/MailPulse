'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Alert,
  App,
  Button,
  Card,
  Col,
  Divider,
  Empty,
  Flex,
  Input,
  Pagination,
  Row,
  Select,
  Skeleton,
  Space,
  Tag,
  Typography,
} from 'antd';
import {
  AppstoreOutlined,
  ArrowRightOutlined,
  PlusOutlined,
  ReloadOutlined,
  SearchOutlined,
} from '@ant-design/icons';
import PageHeader from '@/components/layout/PageHeader';
import ErrorMessage from '@/components/common/ErrorMessage';
import {
  useCreateTemplate,
  useDeleteTemplate,
  useDuplicateTemplate,
  useTemplatesList,
} from '@/hooks/useTemplates';
import { useAuthStore } from '@/store/useAuthStore';
import {
  BLUEPRINT_CATEGORIES,
  STARTER_BLUEPRINTS,
  TEMPLATE_STATUS_OPTIONS,
} from '@/features/templates/constants/starterBlueprints';
import { getUserFriendlyErrorMessage } from '@/utils/handleApiError';
import { ROUTES } from '@/constants/routes';
import TemplateCard from './TemplateCard';
import CreateTemplateModal from './CreateTemplateModal';
import TemplateThumbnailPreview from './TemplateThumbnailPreview';

const DEFAULT_PAGE_SIZE = 12;

export default function TemplateLibrary() {
  const router = useRouter();
  const { notification } = App.useApp();
  const galleryRef = useRef(null);

  const membership = useAuthStore((state) => state.membership);
  const templatePerms = membership?.role?.permissions?.templates || {};

  const canView = Boolean(templatePerms.view);
  const canCreate = Boolean(templatePerms.create);
  const canUpdate = Boolean(templatePerms.update);
  const canDelete = Boolean(templatePerms.delete);

  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [page, setPage] = useState(1);
  const [galleryCategory, setGalleryCategory] = useState('all');
  const [createOpen, setCreateOpen] = useState(false);
  const [createInitialBlueprint, setCreateInitialBlueprint] = useState('blank');
  const [activeDuplicateId, setActiveDuplicateId] = useState(null);
  const [activeDeleteId, setActiveDeleteId] = useState(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 350);

    return () => clearTimeout(timer);
  }, [searchInput]);

  const {
    data,
    isLoading,
    isFetching,
    isError,
    error,
    refetch,
  } = useTemplatesList(
    {
      page,
      limit: DEFAULT_PAGE_SIZE,
      search: debouncedSearch,
      status: statusFilter,
    },
    { enabled: canView },
  );

  const createMutation = useCreateTemplate();
  const duplicateMutation = useDuplicateTemplate();
  const deleteMutation = useDeleteTemplate();

  const items = data?.items || [];
  const pagination = data?.pagination || {
    page: 1,
    limit: DEFAULT_PAGE_SIZE,
    total: 0,
    totalPages: 0,
  };

  const starterGalleryItems = useMemo(() => {
    const designed = STARTER_BLUEPRINTS.filter((bp) => bp.key !== 'blank');
    if (galleryCategory === 'all') return designed;
    return designed.filter((bp) => bp.category === galleryCategory);
  }, [galleryCategory]);

  const hasActiveFilters = Boolean(debouncedSearch) || statusFilter !== 'ALL';

  const openCreateModal = (blueprintKey = 'blank') => {
    setCreateInitialBlueprint(blueprintKey);
    setCreateOpen(true);
  };

  const scrollToGallery = () => {
    galleryRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleStatusChange = (value) => {
    setStatusFilter(value);
    setPage(1);
  };

  const handleResetFilters = () => {
    setSearchInput('');
    setDebouncedSearch('');
    setStatusFilter('ALL');
    setPage(1);
  };

  const handleCreateTemplate = async (payload) => {
    const created = await createMutation.mutateAsync(payload);
    setCreateOpen(false);
    setPage(1);

    notification.success({
      title: 'Template created',
      description: `"${created.name}" is ready in the editor.`,
      placement: 'topRight',
    });

    if (created?.id) {
      router.push(ROUTES.TEMPLATE_EDITOR(created.id));
    }
  };

  const handleEditTemplate = (template) => {
    if (template?.id) {
      router.push(ROUTES.TEMPLATE_EDITOR(template.id));
    }
  };

  const handleDuplicateTemplate = async (template) => {
    setActiveDuplicateId(template.id);
    try {
      const duplicated = await duplicateMutation.mutateAsync(template.id);
      notification.success({
        title: 'Template duplicated',
        description: `Created draft copy "${duplicated?.name || `${template.name} (Copy)`}".`,
        placement: 'topRight',
      });
    } catch (err) {
      notification.error({
        title: 'Unable to duplicate template',
        description: getUserFriendlyErrorMessage(err, 'Could not duplicate this template.'),
        placement: 'topRight',
      });
    } finally {
      setActiveDuplicateId(null);
    }
  };

  const handleDeleteTemplate = async (template) => {
    setActiveDeleteId(template.id);
    try {
      await deleteMutation.mutateAsync(template.id);
      if (items.length === 1 && page > 1) {
        setPage(page - 1);
      }
      notification.success({
        title: 'Template deleted',
        description: `"${template.name}" was removed from your library.`,
        placement: 'topRight',
      });
    } catch (err) {
      notification.error({
        title: 'Unable to delete template',
        description: getUserFriendlyErrorMessage(err, 'Could not delete this template.'),
        placement: 'topRight',
      });
    } finally {
      setActiveDeleteId(null);
    }
  };

  if (!canView) {
    return (
      <Flex vertical gap="large">
        <PageHeader
          title="Email Templates"
          subtitle="Create and manage reusable, responsive email layouts for your campaigns."
        />
        <Alert
          type="warning"
          showIcon
          title="Access restricted"
          description="Your current role does not have permission to view email templates. Contact your organization administrator if you need access."
        />
      </Flex>
    );
  }

  return (
    <Flex vertical gap="large">
      <PageHeader
        title="Email Templates"
        subtitle="Manage reusable designs and craft responsive campaigns in minutes."
      />

      {/* Creative hero banner */}
      <Card
        style={{
          borderRadius: 16,
          overflow: 'hidden',
          borderColor: '#E2E8F0',
        }}
        styles={{ body: { padding: '28px 32px' } }}
      >
        <Row gutter={[24, 24]} align="middle">
          <Col xs={24} md={14} lg={15}>
            <Flex vertical gap="middle">
              <Space size="small">
                <Tag color="geekblue" style={{ margin: 0 }}>
                  MailPulse Studio
                </Tag>
              </Space>
              <Typography.Title level={2} style={{ margin: 0, color: '#0F172A' }}>
                Create beautiful emails that get results.
              </Typography.Title>
              <Typography.Paragraph
                type="secondary"
                style={{ margin: 0, maxWidth: 540, fontSize: 15 }}
              >
                Start from a clean blank canvas or pick a thoughtfully structured layout, then
                personalize every section with our drag-and-drop builder and instant preview.
              </Typography.Paragraph>
              <Space wrap size="middle" style={{ paddingTop: 4 }}>
                {canCreate ? (
                  <Button
                    type="primary"
                    size="large"
                    icon={<PlusOutlined />}
                    onClick={() => router.push(ROUTES.TEMPLATES_NEW)}
                  >
                    Create New Email
                  </Button>
                ) : null}
                <Button
                  size="large"
                  icon={<AppstoreOutlined />}
                  onClick={scrollToGallery}
                >
                  Browse Starter Layouts
                </Button>
              </Space>
            </Flex>
          </Col>

          <Col xs={0} md={10} lg={9}>
            <Flex
              justify="center"
              align="center"
              gap="small"
              style={{
                backgroundColor: '#F1F5F9',
                borderRadius: 12,
                padding: '18px 16px',
                border: '1px solid #E2E8F0',
              }}
            >
              <div style={{ flex: 1 }}>
                <TemplateThumbnailPreview blueprintKey="announcement" compact />
              </div>
              <div style={{ flex: 1 }}>
                <TemplateThumbnailPreview blueprintKey="two-column-newsletter" compact />
              </div>
            </Flex>
          </Col>
        </Row>
      </Card>

      {/* Quick-start creation options */}
      {canCreate ? (
        <Row gutter={[16, 16]}>
          <Col xs={24} md={12}>
            <Card
              hoverable
              onClick={() => openCreateModal('blank')}
              style={{ borderRadius: 12, height: '100%' }}
              styles={{ body: { padding: '20px 24px' } }}
            >
              <Flex align="center" justify="space-between" gap="middle" wrap="wrap">
                <Flex vertical gap={4} style={{ flex: 1, minWidth: 200 }}>
                  <Typography.Title level={5} style={{ margin: 0 }}>
                    Blank Canvas
                  </Typography.Title>
                  <Typography.Text type="secondary">
                    Build a custom layout from scratch with full control over sections and blocks.
                  </Typography.Text>
                  <Space size={6} style={{ paddingTop: 6 }}>
                    <Typography.Text strong style={{ color: '#4F46E5' }}>
                      Start blank
                    </Typography.Text>
                    <ArrowRightOutlined style={{ color: '#4F46E5', fontSize: 12 }} />
                  </Space>
                </Flex>
                <div style={{ width: 120, borderRadius: 8, overflow: 'hidden', border: '1px solid #E2E8F0' }}>
                  <TemplateThumbnailPreview blueprintKey="blank" compact />
                </div>
              </Flex>
            </Card>
          </Col>

          <Col xs={24} md={12}>
            <Card
              hoverable
              onClick={() => openCreateModal('announcement')}
              style={{ borderRadius: 12, height: '100%' }}
              styles={{ body: { padding: '20px 24px' } }}
            >
              <Flex align="center" justify="space-between" gap="middle" wrap="wrap">
                <Flex vertical gap={4} style={{ flex: 1, minWidth: 200 }}>
                  <Typography.Title level={5} style={{ margin: 0 }}>
                    Start with a Template
                  </Typography.Title>
                  <Typography.Text type="secondary">
                    Pick from newsletters, promotions, product launches, welcome emails, and events.
                  </Typography.Text>
                  <Space size={6} style={{ paddingTop: 6 }}>
                    <Typography.Text strong style={{ color: '#4F46E5' }}>
                      Choose a layout
                    </Typography.Text>
                    <ArrowRightOutlined style={{ color: '#4F46E5', fontSize: 12 }} />
                  </Space>
                </Flex>
                <div style={{ width: 120, borderRadius: 8, overflow: 'hidden', border: '1px solid #E2E8F0' }}>
                  <TemplateThumbnailPreview blueprintKey="product-launch" compact />
                </div>
              </Flex>
            </Card>
          </Col>
        </Row>
      ) : null}

      {/* Saved organization templates (real backend API) */}
      <Flex vertical gap="middle">
        <Flex align="center" justify="space-between" wrap="wrap" gap="middle">
          <Flex vertical gap={2}>
            <Typography.Title level={4} style={{ margin: 0 }}>
              Your Templates
            </Typography.Title>
            <Typography.Text type="secondary">
              Saved designs inside your workspace.
            </Typography.Text>
          </Flex>

          <Space wrap size="middle">
            <Input
              allowClear
              prefix={<SearchOutlined />}
              placeholder="Search by name or subject"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              style={{ minWidth: 230 }}
            />
            <Select
              value={statusFilter}
              onChange={handleStatusChange}
              options={TEMPLATE_STATUS_OPTIONS}
              aria-label="Filter templates by status"
              style={{ minWidth: 140 }}
            />
            {pagination.total > 0 ? (
              <Tag style={{ margin: 0 }}>
                {pagination.total} {pagination.total === 1 ? 'template' : 'templates'}
              </Tag>
            ) : null}
            <Button
              icon={<ReloadOutlined />}
              loading={isFetching && !isLoading}
              onClick={() => refetch()}
            >
              Refresh
            </Button>
          </Space>
        </Flex>

        {isLoading ? (
          <Row gutter={[20, 20]}>
            {[1, 2, 3, 4, 5, 6].map((idx) => (
              <Col key={idx} xs={24} md={12} xl={8}>
                <Card style={{ borderRadius: 12 }}>
                  <Skeleton active paragraph={{ rows: 4 }} />
                </Card>
              </Col>
            ))}
          </Row>
        ) : isError ? (
          <ErrorMessage
            title="Could not load email templates"
            description={getUserFriendlyErrorMessage(error, 'Failed to fetch your template library.')}
            onRetry={() => refetch()}
          />
        ) : items.length === 0 ? (
          <Card style={{ borderRadius: 14, borderStyle: 'dashed' }}>
            <Empty
              description={
                <Flex vertical gap={4} align="center">
                  <Typography.Title level={5} style={{ margin: 0 }}>
                    {hasActiveFilters ? 'No matching templates found' : 'Your template library is ready'}
                  </Typography.Title>
                  <Typography.Text type="secondary">
                    {hasActiveFilters
                      ? 'Try clearing your search terms or switching the status filter.'
                      : 'Create your first email from a blank canvas or select a starter layout below.'}
                  </Typography.Text>
                </Flex>
              }
            >
              <Space wrap>
                {hasActiveFilters ? (
                  <Button onClick={handleResetFilters}>Clear Filters</Button>
                ) : (
                  <>
                    {canCreate ? (
                      <Button
                        type="primary"
                        icon={<PlusOutlined />}
                        onClick={() => router.push(ROUTES.TEMPLATES_NEW)}
                      >
                        Create New Email
                      </Button>
                    ) : null}
                    <Button onClick={scrollToGallery}>Explore Starter Layouts</Button>
                  </>
                )}
              </Space>
            </Empty>
          </Card>
        ) : (
          <>
            <Row gutter={[20, 20]}>
              {items.map((template) => (
                <Col key={template.id} xs={24} md={12} xl={8}>
                  <TemplateCard
                    template={template}
                    canUpdate={canUpdate}
                    canCreate={canCreate}
                    canDelete={canDelete}
                    isDuplicating={activeDuplicateId === template.id && duplicateMutation.isPending}
                    isDeleting={activeDeleteId === template.id && deleteMutation.isPending}
                    onEdit={handleEditTemplate}
                    onDuplicate={handleDuplicateTemplate}
                    onDelete={handleDeleteTemplate}
                  />
                </Col>
              ))}
            </Row>

            {pagination.total > pagination.limit ? (
              <Flex justify="center">
                <Pagination
                  current={pagination.page}
                  pageSize={pagination.limit}
                  total={pagination.total}
                  showSizeChanger={false}
                  onChange={(nextPage) => setPage(nextPage)}
                />
              </Flex>
            ) : null}
          </>
        )}
      </Flex>

      <Divider style={{ margin: '8px 0' }} plain />

      {/* Starter Layout Gallery (client-side blueprints creating real templates via POST /templates) */}
      <div ref={galleryRef}>
        <Flex vertical gap="middle">
          <Flex align="center" justify="space-between" wrap="wrap" gap="small">
            <Flex vertical gap={2}>
              <Typography.Title level={4} style={{ margin: 0 }}>
                Starter Layout Gallery
              </Typography.Title>
              <Typography.Text type="secondary">
                Ready-to-customize layouts that save as a new draft in your workspace.
              </Typography.Text>
            </Flex>
          </Flex>

          <Flex wrap="wrap" gap="small">
            {BLUEPRINT_CATEGORIES.map((category) => {
              const active = galleryCategory === category.key;
              return (
                <Tag.CheckableTag
                  key={category.key}
                  checked={active}
                  onChange={() => setGalleryCategory(category.key)}
                  style={{
                    padding: '5px 14px',
                    borderRadius: 18,
                    fontSize: 13,
                    border: active ? '1px solid #4F46E5' : '1px solid #E2E8F0',
                  }}
                >
                  {category.label}
                </Tag.CheckableTag>
              );
            })}
          </Flex>

          <Row gutter={[20, 20]}>
            {starterGalleryItems.map((blueprint) => (
              <Col key={blueprint.key} xs={24} md={12} xl={8}>
                <Card
                  hoverable
                  cover={<TemplateThumbnailPreview blueprintKey={blueprint.key} />}
                  styles={{ body: { padding: '14px 16px' } }}
                  style={{ borderRadius: 12, overflow: 'hidden', height: '100%' }}
                  actions={
                    canCreate
                      ? [
                          <Button
                            key="use"
                            type="link"
                            icon={<ArrowRightOutlined />}
                            iconPlacement="end"
                            onClick={() => openCreateModal(blueprint.key)}
                          >
                            Use Template
                          </Button>,
                        ]
                      : undefined
                  }
                >
                  <Flex vertical gap={6}>
                    <Flex align="center" justify="space-between" gap="small">
                      <Typography.Text strong ellipsis style={{ fontSize: 15 }}>
                        {blueprint.title}
                      </Typography.Text>
                      <Tag color="geekblue" style={{ margin: 0 }}>
                        {blueprint.categoryLabel}
                      </Tag>
                    </Flex>
                    <Typography.Paragraph
                      type="secondary"
                      ellipsis={{ rows: 2 }}
                      style={{ marginBottom: 0, fontSize: 13 }}
                    >
                      {blueprint.description}
                    </Typography.Paragraph>
                  </Flex>
                </Card>
              </Col>
            ))}
          </Row>
        </Flex>
      </div>

      <CreateTemplateModal
        open={createOpen}
        initialBlueprint={createInitialBlueprint}
        isSubmitting={createMutation.isPending}
        onCancel={() => setCreateOpen(false)}
        onCreate={handleCreateTemplate}
      />
    </Flex>
  );
}
