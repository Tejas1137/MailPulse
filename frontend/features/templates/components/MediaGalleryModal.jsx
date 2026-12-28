'use client';

import { useEffect, useState } from 'react';
import {
  Alert,
  App,
  Button,
  Card,
  Col,
  Empty,
  Flex,
  Input,
  Modal,
  Pagination,
  Popconfirm,
  Progress,
  Row,
  Select,
  Skeleton,
  Space,
  Tag,
  Typography,
  Upload,
} from 'antd';
import {
  CheckCircleFilled,
  CloudUploadOutlined,
  DeleteOutlined,
  PictureOutlined,
  ReloadOutlined,
  SearchOutlined,
} from '@ant-design/icons';
import {
  useDeleteTemplateAsset,
  useTemplateAssetsList,
  useUploadTemplateAsset,
} from '@/hooks/useTemplates';
import { useAuthStore } from '@/store/useAuthStore';
import { getUserFriendlyErrorMessage } from '@/utils/handleApiError';

const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];
const MAX_SIZE_BYTES = 5 * 1024 * 1024;

const MIME_FILTER_OPTIONS = [
  { label: 'All formats', value: 'ALL' },
  { label: 'JPEG', value: 'image/jpeg' },
  { label: 'PNG', value: 'image/png' },
  { label: 'GIF', value: 'image/gif' },
  { label: 'WebP', value: 'image/webp' },
];

function formatBytes(bytes) {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function MediaGalleryModal({ open, currentUrl, onSelect, onClose }) {
  const { notification } = App.useApp();
  const membership = useAuthStore((state) => state.membership);
  const perms = membership?.role?.permissions?.templates || {};
  const canView = Boolean(perms.view);
  const canUpload = Boolean(perms.create);
  const canDelete = Boolean(perms.delete);

  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [mimeFilter, setMimeFilter] = useState('ALL');
  const [page, setPage] = useState(1);
  const [uploadErrorMsg, setUploadErrorMsg] = useState('');
  const [uploadPercent, setUploadPercent] = useState(0);
  const [selectedAssetId, setSelectedAssetId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    if (open) {
      setUploadErrorMsg('');
      setUploadPercent(0);
      setSelectedAssetId(null);
    }
  }, [open]);

  const { data, isLoading, isFetching, isError, error, refetch } = useTemplateAssetsList(
    {
      page,
      limit: 12,
      search: debouncedSearch,
      mimeType: mimeFilter,
    },
    { enabled: open && canView },
  );

  const uploadMutation = useUploadTemplateAsset();
  const deleteMutation = useDeleteTemplateAsset();

  const items = data?.items || [];
  const pagination = data?.pagination || { page: 1, limit: 12, total: 0, totalPages: 0 };

  const handleBeforeUpload = (file) => {
    setUploadErrorMsg('');
    if (!ALLOWED_TYPES.includes(file.type)) {
      const msg =
        'Only JPEG, PNG, GIF, and WebP images are supported (SVG and video files are not allowed).';
      setUploadErrorMsg(msg);
      notification.error({
        title: 'Unsupported format',
        description: msg,
        placement: 'topRight',
      });
      return Upload.LIST_IGNORE;
    }

    if (file.size > MAX_SIZE_BYTES) {
      const msg = 'Maximum image upload size is 5 MB.';
      setUploadErrorMsg(msg);
      notification.error({
        title: 'File too large',
        description: msg,
        placement: 'topRight',
      });
      return Upload.LIST_IGNORE;
    }

    return true;
  };

  const handleCustomUpload = async ({ file, onSuccess, onError }) => {
    setUploadErrorMsg('');
    setUploadPercent(10);
    try {
      const uploaded = await uploadMutation.mutateAsync({
        file,
        onUploadProgress: (pct) => setUploadPercent(pct),
      });
      setUploadPercent(100);
      onSuccess?.(uploaded);
      notification.success({
        title: 'Image uploaded',
        description: `"${uploaded?.originalFilename || file.name}" was saved to your workspace gallery.`,
        placement: 'topRight',
      });
      if (uploaded?.id || uploaded?.assetId) {
        setSelectedAssetId(uploaded.id || uploaded.assetId);
      }
    } catch (err) {
      const status = err?.status || err?.response?.status;
      const msg =
        status === 413
          ? 'This image exceeds the 5 MB upload limit. Please compress or resize it and try again.'
          : getUserFriendlyErrorMessage(err, 'Could not upload the image.');
      setUploadErrorMsg(msg);
      notification.error({
        title: 'Upload failed',
        description: msg,
        placement: 'topRight',
      });
      onError?.(err);
    } finally {
      setTimeout(() => setUploadPercent(0), 600);
    }
  };

  const handleDeleteAsset = async (asset) => {
    setDeletingId(asset.id);
    try {
      await deleteMutation.mutateAsync(asset.id);
      if (selectedAssetId === asset.id) {
        setSelectedAssetId(null);
      }
      notification.success({
        title: 'Image deleted',
        description: `"${asset.originalFilename}" was removed from your gallery.`,
        placement: 'topRight',
      });
    } catch (err) {
      const msg = getUserFriendlyErrorMessage(err, 'Could not delete this image.');
      notification.error({
        title: 'Delete failed',
        description: msg,
        placement: 'topRight',
      });
    } finally {
      setDeletingId(null);
    }
  };

  const selectedAsset = items.find((item) => item.id === selectedAssetId) || null;

  const handleUseSelected = () => {
    if (!selectedAsset?.publicUrl) {
      notification.warning({
        title: 'Public delivery URL unavailable',
        description:
          'Public asset delivery is not configured for this environment. Contact your administrator to configure STORAGE_PUBLIC_BASE_URL.',
        placement: 'topRight',
      });
      return;
    }

    onSelect({
      url: selectedAsset.publicUrl,
      alt:
        selectedAsset.altText ||
        selectedAsset.originalFilename?.replace(/\.[^.]+$/, '') ||
        'Email image',
    });
    onClose();
  };

  return (
    <Modal
      open={open}
      title={
        <Space size="small">
          <PictureOutlined style={{ color: '#4F46E5' }} />
          <span>Media Gallery</span>
        </Space>
      }
      width={860}
      onCancel={onClose}
      destroyOnHidden
      footer={
        <Flex align="center" justify="space-between" wrap="wrap" gap="small">
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            Supports JPEG, PNG, GIF &amp; WebP (max 5 MB). For videos, select a thumbnail image and paste your YouTube/Vimeo link in Link URL.
          </Typography.Text>
          <Space>
            <Button onClick={onClose}>Cancel</Button>
            <Button
              type="primary"
              disabled={!selectedAsset || !selectedAsset.publicUrl}
              onClick={handleUseSelected}
            >
              Use Selected Image
            </Button>
          </Space>
        </Flex>
      }
    >
      <Flex vertical gap="middle">
        {uploadErrorMsg ? (
          <Alert
            type="error"
            showIcon
            closable
            title="Image upload error"
            description={uploadErrorMsg}
            onClose={() => setUploadErrorMsg('')}
          />
        ) : null}

        {canUpload ? (
          <Flex vertical gap="small">
            <Upload.Dragger
              accept=".jpg,.jpeg,.png,.gif,.webp,image/jpeg,image/png,image/gif,image/webp"
              multiple={false}
              showUploadList={false}
              disabled={uploadMutation.isPending}
              beforeUpload={handleBeforeUpload}
              customRequest={handleCustomUpload}
            >
              <Flex vertical align="center" gap={6} style={{ padding: '8px 16px' }}>
                <CloudUploadOutlined style={{ fontSize: 28, color: '#4F46E5' }} />
                <Typography.Text strong>
                  {uploadMutation.isPending
                    ? 'Uploading image to your workspace...'
                    : 'Click or drag an image here to upload'}
                </Typography.Text>
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                  JPEG, PNG, GIF, or WebP · Max 5 MB · Stored securely in your organization database
                </Typography.Text>
              </Flex>
            </Upload.Dragger>
            {uploadMutation.isPending || uploadPercent > 0 ? (
              <Progress
                percent={uploadPercent}
                size="small"
                status={uploadPercent === 100 ? 'success' : 'active'}
              />
            ) : null}
          </Flex>
        ) : null}

        <Flex align="center" justify="space-between" wrap="wrap" gap="small">
          <Space wrap size="small">
            <Input
              allowClear
              prefix={<SearchOutlined />}
              placeholder="Search filename..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              style={{ width: 220 }}
            />
            <Select
              value={mimeFilter}
              options={MIME_FILTER_OPTIONS}
              onChange={(value) => {
                setMimeFilter(value);
                setPage(1);
              }}
              style={{ width: 130 }}
            />
          </Space>
          <Button
            size="small"
            icon={<ReloadOutlined />}
            loading={isFetching && !isLoading}
            onClick={() => refetch()}
          >
            Refresh
          </Button>
        </Flex>

        {isLoading ? (
          <Row gutter={[12, 12]}>
            {[1, 2, 3, 4].map((idx) => (
              <Col key={idx} xs={12} sm={8} md={6}>
                <Card size="small">
                  <Skeleton active paragraph={{ rows: 2 }} />
                </Card>
              </Col>
            ))}
          </Row>
        ) : isError ? (
          <Alert
            type="error"
            showIcon
            title="Could not load gallery"
            description={getUserFriendlyErrorMessage(error, 'Failed to fetch uploaded images.')}
            action={
              <Button size="small" danger onClick={() => refetch()}>
                Retry
              </Button>
            }
          />
        ) : items.length === 0 ? (
          <Empty
            description={
              debouncedSearch || mimeFilter !== 'ALL'
                ? 'No images match your filter.'
                : 'No uploaded images yet. Upload one above or paste an image URL in the inspector.'
            }
          />
        ) : (
          <>
            <Row gutter={[12, 12]}>
              {items.map((asset) => {
                const isSelected =
                  selectedAssetId === asset.id ||
                  (!selectedAssetId && currentUrl && asset.publicUrl === currentUrl);
                const bytes = asset.fileSize ?? asset.sizeBytes;

                return (
                  <Col key={asset.id} xs={12} sm={8} md={6}>
                    <Card
                      size="small"
                      hoverable
                      onClick={() => setSelectedAssetId(asset.id)}
                      style={{
                        borderRadius: 10,
                        overflow: 'hidden',
                        borderColor: isSelected ? '#4F46E5' : undefined,
                        borderWidth: isSelected ? 2 : 1,
                        height: '100%',
                      }}
                      styles={{ body: { padding: 8 } }}
                      cover={
                        <Flex
                          align="center"
                          justify="center"
                          style={{
                            height: 110,
                            backgroundColor: '#F1F5F9',
                            position: 'relative',
                            overflow: 'hidden',
                          }}
                        >
                          {asset.publicUrl ? (
                            <img
                              src={asset.publicUrl}
                              alt={asset.altText || asset.originalFilename}
                              style={{
                                maxWidth: '100%',
                                maxHeight: '100%',
                                objectFit: 'cover',
                              }}
                            />
                          ) : (
                            <PictureOutlined style={{ fontSize: 28, color: '#94A3B8' }} />
                          )}
                          {isSelected ? (
                            <CheckCircleFilled
                              style={{
                                position: 'absolute',
                                top: 6,
                                right: 6,
                                fontSize: 18,
                                color: '#4F46E5',
                                backgroundColor: '#FFFFFF',
                                borderRadius: '50%',
                              }}
                            />
                          ) : null}
                        </Flex>
                      }
                    >
                      <Flex vertical gap={4}>
                        <Typography.Text strong ellipsis style={{ fontSize: 12 }}>
                          {asset.originalFilename}
                        </Typography.Text>
                        <Flex align="center" justify="space-between">
                          <Space size={4}>
                            <Tag style={{ margin: 0, fontSize: 10 }}>
                              {formatBytes(bytes)}
                            </Tag>
                            {asset.width && asset.height ? (
                              <Typography.Text type="secondary" style={{ fontSize: 10 }}>
                                {asset.width}×{asset.height}
                              </Typography.Text>
                            ) : null}
                          </Space>
                          {canDelete ? (
                            <Popconfirm
                              title="Delete this image?"
                              description="Emails already referencing this URL will stop loading it immediately."
                              okText="Delete"
                              okButtonProps={{ danger: true, loading: deletingId === asset.id }}
                              onConfirm={(e) => {
                                e?.stopPropagation?.();
                                handleDeleteAsset(asset);
                              }}
                              onCancel={(e) => e?.stopPropagation?.()}
                            >
                              <Button
                                size="small"
                                type="text"
                                danger
                                icon={<DeleteOutlined />}
                                onClick={(e) => e.stopPropagation()}
                                aria-label="Delete image asset"
                              />
                            </Popconfirm>
                          ) : null}
                        </Flex>
                        {!asset.publicUrl ? (
                          <Typography.Text type="warning" style={{ fontSize: 10 }}>
                            No public URL configured
                          </Typography.Text>
                        ) : null}
                      </Flex>
                    </Card>
                  </Col>
                );
              })}
            </Row>

            {pagination.total > pagination.limit ? (
              <Flex justify="center">
                <Pagination
                  size="small"
                  current={pagination.page}
                  pageSize={pagination.limit}
                  total={pagination.total}
                  showSizeChanger={false}
                  onChange={setPage}
                />
              </Flex>
            ) : null}
          </>
        )}
      </Flex>
    </Modal>
  );
}
