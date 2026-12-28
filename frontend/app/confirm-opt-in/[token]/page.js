'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { Card, Flex, Result, Spin } from 'antd';
import { confirmPublicOptIn } from '@/services/api/landingPageService';

export default function ConfirmOptInPage() {
  const params = useParams();
  const token = typeof params?.token === 'string' ? params.token : '';

  const [state, setState] = useState('loading');
  const [messageText, setMessageText] = useState('');

  useEffect(() => {
    if (!token) {
      setState('error');
      setMessageText('Confirmation token is missing.');
      return;
    }
    let mounted = true;
    confirmPublicOptIn(token)
      .then((res) => {
        if (!mounted) return;
        setState('success');
        setMessageText(res?.message || 'Your subscription has been confirmed!');
      })
      .catch((err) => {
        if (!mounted) return;
        setState('error');
        setMessageText(
          err?.response?.data?.message || 'This confirmation link is invalid, expired, or already used.',
        );
      });
    return () => {
      mounted = false;
    };
  }, [token]);

  return (
    <Flex
      align="center"
      justify="center"
      style={{ minHeight: '100vh', padding: 16, backgroundColor: '#F1F5F9' }}
    >
      <Card style={{ width: '100%', maxWidth: 480 }}>
        {state === 'loading' ? (
          <Flex justify="center" style={{ padding: 32 }}>
            <Spin size="large" />
          </Flex>
        ) : state === 'success' ? (
          <Result status="success" title="Subscription Confirmed" subTitle={messageText} />
        ) : (
          <Result status="error" title="Unable to Confirm" subTitle={messageText} />
        )}
      </Card>
    </Flex>
  );
}
