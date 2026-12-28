'use client';

import { Button, Card, Flex, Popconfirm, Space, Tooltip, Typography } from 'antd';
import {
  ClockCircleOutlined,
  CopyOutlined,
  DeleteOutlined,
  EditOutlined,
} from '@ant-design/icons';
import { TEMPLATE_STATUS_META } from '@/features/templates/constants/starterBlueprints';
import { formatDateTime, formatRelativeTime } from '@/utils/formatDate';
import { SavedTemplatePreview } from './TemplateThumbnailPreview';

export default function TemplateCard({
  template,
  canUpdate,
  canCreate,
  canDelete,
  isDuplicating,
  isDeleting,
  onEdit,
  onDuplicate,
  onDelete,
}) {
  const statusMeta = TEMPLATE_STATUS_META[template.status] || {
    label: template.status || 'Draft',
    color: 'default',
  };

  const actions = [];

  if (canUpdate) {
    actions.push(
      <Tooltip key="edit" title="Edit in drag-and-drop builder">
        <Button type="text" size="small" icon={<EditOutlined />} onClick={() => onEdit(template)}>
          Edit
        </Button>
      </Tooltip>,
    );
  }

  if (canCreate) {
    actions.push(
      <Tooltip key="duplicate" title="Duplicate as Draft">
        <Button
          type="text"
          size="small"
          icon={<CopyOutlined />}
          loading={isDuplicating}
          disabled={isDeleting}
          onClick={() => onDuplicate(template)}
        >
          Duplicate
        </Button>
      </Tooltip>,
    );
  }

  if (canDelete) {
    actions.push(
      <Popconfirm
        key="delete"
        title="Delete this template?"
        description={`"${template.name}" will be removed from your template library.`}
        okText="Delete"
        okButtonProps={{ danger: true, loading: isDeleting }}
        cancelText="Cancel"
        onConfirm={() => onDelete(template)}
      >
        <Button
          type="text"
          size="small"
          danger
          icon={<DeleteOutlined />}
          loading={isDeleting}
          disabled={isDuplicating}
        >
          Delete
        </Button>
      </Popconfirm>,
    );
  }

  return (
    <Card
      hoverable
      styles={{
        body: { padding: '14px 16px' },
      }}
      style={{
        overflow: 'hidden',
        borderRadius: 12,
        height: '100%',
      }}
      cover={<SavedTemplatePreview template={template} statusMeta={statusMeta} />}
      actions={actions.length > 0 ? actions : undefined}
    >
      <Flex vertical gap={6}>
        <Typography.Text strong ellipsis style={{ fontSize: 15 }}>
          {template.name}
        </Typography.Text>

        <Typography.Text ellipsis>
          {template.subject || (
            <Typography.Text type="secondary">No subject line yet</Typography.Text>
          )}
        </Typography.Text>

        <Typography.Paragraph
          type="secondary"
          ellipsis={{ rows: 1 }}
          style={{ marginBottom: 4, fontSize: 13 }}
        >
          {template.previewText || 'Add preview text to boost inbox opens.'}
        </Typography.Paragraph>

        <Tooltip title={`Last updated: ${formatDateTime(template.updatedAt)}`}>
          <Space size={6}>
            <ClockCircleOutlined style={{ fontSize: 12, color: '#94A3B8' }} />
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              Updated {formatRelativeTime(template.updatedAt)}
            </Typography.Text>
          </Space>
        </Tooltip>
      </Flex>
    </Card>
  );
}
