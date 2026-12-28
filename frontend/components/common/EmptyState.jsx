'use client';

import { Button, Card, Empty, Typography } from 'antd';

export default function EmptyState({
  title = 'Module Ready for Development',
  description = 'This workspace section is initialized as part of the Step 1 foundation. Business functionality will be added in upcoming steps.',
  actionLabel,
  onAction,
}) {
  return (
    <Card>
      <Empty
        description={
          <>
            <Typography.Title level={5}>{title}</Typography.Title>
            <Typography.Paragraph type="secondary">{description}</Typography.Paragraph>
          </>
        }
      >
        {actionLabel && onAction ? (
          <Button type="primary" onClick={onAction}>
            {actionLabel}
          </Button>
        ) : null}
      </Empty>
    </Card>
  );
}
