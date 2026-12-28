'use client';

import { Alert, Button } from 'antd';

export default function ErrorMessage({
  title = 'Something went wrong',
  description = 'Unable to load this information. Please try again.',
  onRetry,
}) {
  return (
    <Alert
      type="error"
      showIcon
      title={title}
      description={description}
      action={
        onRetry ? (
          <Button size="small" danger onClick={onRetry}>
            Retry
          </Button>
        ) : null
      }
    />
  );
}
