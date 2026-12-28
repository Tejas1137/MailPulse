'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { Alert, Button, Card, Flex, Result, Spin, Typography } from 'antd';
import {
  confirmPublicUnsubscribe,
  previewPublicUnsubscribe,
} from '@/services/api/campaignService';
import { getUserFriendlyErrorMessage } from '@/utils/handleApiError';

export default function UnsubscribePage() {
  const params = useParams();
  const token = typeof params?.token === 'string' ? params.token : '';

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [info, setInfo] = useState(null);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!token) {
      setError('Missing unsubscribe token.');
      setLoading(false);
      return;
    }
    let mounted = true;
    previewPublicUnsubscribe(token)
      .then((res) => {
        if (!mounted) return;
        setInfo(res);
        if (res?.alreadyUnsubscribed) setDone(true);
      })
      .catch((err) => {
        if (!mounted) return;
        setError(getUserFriendlyErrorMessage(err, 'Invalid or expired unsubscribe link.'));
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [token]);

  const handleConfirm = async () => {
    setSubmitting(true);
    setError('');
    try {
      await confirmPublicUnsubscribe(token);
      setDone(true);
    } catch (err) {
      setError(getUserFriendlyErrorMessage(err, 'Could not process unsubscribe request.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Flex
      align="center"
      justify="center"
      style={{ minHeight: '100vh', padding: 16, backgroundColor: '#f5f7fa' }}
    >
      <Card style={{ width: '100%', maxWidth: 480 }}>
        {loading ? (
          <Flex justify="center" style={{ padding: 32 }}>
            <Spin />
          </Flex>
        ) : error ? (
          <Result status="error" title="Unable to unsubscribe" subTitle={error} />
        ) : done ? (
          <Result
            status="success"
            title="You are unsubscribed"
            subTitle={`${info?.email || 'Your email address'} will no longer receive marketing emails from ${info?.organizationName || 'this sender'}.`}
          />
        ) : (
          <Flex vertical gap="middle">
            <Typography.Title level={4} style={{ margin: 0 }}>
              Unsubscribe from marketing emails
            </Typography.Title>
            <Alert
              type="info"
              showIcon
              title={info?.email}
              description={`Stop receiving marketing emails from ${info?.organizationName || 'this organization'}.`}
            />
            <Button
              type="primary"
              danger
              block
              loading={submitting}
              onClick={handleConfirm}
            >
              Confirm Unsubscribe
            </Button>
          </Flex>
        )}
      </Card>
    </Flex>
  );
}
