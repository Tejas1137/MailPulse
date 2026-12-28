'use client';

import { Card, Flex, Skeleton, Spin, Typography } from 'antd';

export default function Loading({ message = 'Loading...', variant = 'spinner' }) {
  if (variant === 'card') {
    return (
      <Card>
        <Skeleton active paragraph={{ rows: 4 }} />
      </Card>
    );
  }

  return (
    <Flex vertical align="center" justify="center" gap="middle">
      <Spin size="large" />
      <Typography.Text type="secondary">{message}</Typography.Text>
    </Flex>
  );
}
