'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Alert, Button, Flex, Result, Space, Typography } from 'antd';
import { CheckCircleOutlined, MailOutlined } from '@ant-design/icons';
import { confirmEmailVerification } from '@/services/api/authService';
import { getUserFriendlyErrorMessage } from '@/utils/handleApiError';
import { formatDateTime } from '@/utils/formatDate';
import { ROUTES } from '@/constants/routes';
import AuthCardShell from './AuthCardShell';

export default function VerifyEmailView() {
  const searchParams = useSearchParams();
  const rawToken = searchParams.get('token');
  const token = typeof rawToken === 'string' ? rawToken.trim() : '';

  const inFlightRef = useRef(false);
  const [submitting, setSubmitting] = useState(false);
  const [successData, setSuccessData] = useState(null);
  const [errorMessage, setErrorMessage] = useState(null);

  const handleVerify = async () => {
    if (!token || inFlightRef.current || successData) {
      return;
    }

    inFlightRef.current = true;
    setSubmitting(true);
    setErrorMessage(null);

    try {
      const response = await confirmEmailVerification(token);
      setSuccessData(response?.data || { verified: true, alreadyVerified: false });
    } catch (error) {
      setErrorMessage(
        getUserFriendlyErrorMessage(
          error,
          'This verification link is invalid, expired, or has already been used.',
        ),
      );
    } finally {
      inFlightRef.current = false;
      setSubmitting(false);
    }
  };

  if (!token) {
    return (
      <AuthCardShell
        title="Verify Email Address"
        subtitle="Confirm your email address to activate your workspace."
        icon={<MailOutlined />}
      >
        <Result
          status="warning"
          title="Verification link is incomplete"
          subTitle="No verification token was found in this link. Please open the full link from your email or request a new verification email."
          extra={
            <Link href={ROUTES.HOME}>
              <Button type="primary">Back to Home</Button>
            </Link>
          }
        />
      </AuthCardShell>
    );
  }

  if (successData) {
    const alreadyVerified = Boolean(successData.alreadyVerified);
    const verifiedAtText = successData.emailVerifiedAt
      ? `Verified on ${formatDateTime(successData.emailVerifiedAt)}.`
      : null;

    return (
      <AuthCardShell
        title="Email Verification"
        icon={<CheckCircleOutlined />}
      >
        <Result
          status="success"
          title={alreadyVerified ? 'Email already verified' : 'Email verified successfully'}
          subTitle={
            alreadyVerified
              ? 'Your email address was already confirmed. You can continue to your workspace.'
              : verifiedAtText || 'Your email address is now confirmed.'
          }
          extra={
            <Space wrap>
              <Link href={ROUTES.LOGIN}>
                <Button type="primary">Sign In</Button>
              </Link>
              <Link href={ROUTES.DASHBOARD}>
                <Button>Open Dashboard</Button>
              </Link>
            </Space>
          }
        />
      </AuthCardShell>
    );
  }

  return (
    <AuthCardShell
      title="Verify Email Address"
      subtitle="Click the button below to confirm your email address."
      icon={<MailOutlined />}
    >
      <Flex vertical gap="middle">
        {errorMessage ? (
          <Alert
            type="error"
            showIcon
            title="Verification failed"
            description={errorMessage}
          />
        ) : (
          <Alert
            type="info"
            showIcon
            title="Ready to verify"
            description="For your security, email verification requires an explicit confirmation click."
          />
        )}

        <Button
          type="primary"
          size="large"
          block
          loading={submitting}
          disabled={submitting}
          onClick={handleVerify}
          icon={<CheckCircleOutlined />}
        >
          Verify Email
        </Button>

        <Typography.Text type="secondary">
          If this link has expired or was already used, please request a new verification email.
        </Typography.Text>
      </Flex>
    </AuthCardShell>
  );
}
