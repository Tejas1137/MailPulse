'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Alert, Button, Flex, Form, Input, Result, Space, Typography } from 'antd';
import { CheckCircleOutlined, LockOutlined } from '@ant-design/icons';
import { confirmPasswordReset } from '@/services/api/authService';
import {
  applyFieldErrorsToForm,
  getUserFriendlyErrorMessage,
} from '@/utils/handleApiError';
import { ROUTES } from '@/constants/routes';
import {
  getAntdPasswordRules,
  getConfirmPasswordRules,
} from './authValidation';
import AuthCardShell from './AuthCardShell';

export default function ResetPasswordForm() {
  const searchParams = useSearchParams();
  const rawToken = searchParams.get('token');
  const token = typeof rawToken === 'string' ? rawToken.trim() : '';

  const [form] = Form.useForm();
  const inFlightRef = useRef(false);
  const [submitting, setSubmitting] = useState(false);
  const [successData, setSuccessData] = useState(null);
  const [errorMessage, setErrorMessage] = useState(null);

  const handleFinish = async (values) => {
    if (!token || inFlightRef.current || successData) {
      return;
    }

    inFlightRef.current = true;
    setSubmitting(true);
    setErrorMessage(null);

    try {
      const response = await confirmPasswordReset({
        token,
        password: values.password,
      });
      form.resetFields();
      setSuccessData(response?.data || { reset: true, revokedSessions: 0 });
    } catch (error) {
      applyFieldErrorsToForm(form, error, ['password']);
      setErrorMessage(
        getUserFriendlyErrorMessage(
          error,
          'This password reset link is invalid, expired, or has already been used.',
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
        title="Reset Password"
        subtitle="Set a new password for your account."
        icon={<LockOutlined />}
      >
        <Result
          status="warning"
          title="Reset link is incomplete"
          subTitle="No reset token was found in this link. Please open the full link from your email or request a new password reset."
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
    const revokedCount = Number.isInteger(successData.revokedSessions)
      ? successData.revokedSessions
      : null;

    return (
      <AuthCardShell
        title="Password Reset Complete"
        icon={<CheckCircleOutlined />}
      >
        <Result
          status="success"
          title="Your password has been updated"
          subTitle={
            revokedCount !== null && revokedCount > 0
              ? `For your security, all existing sessions (${revokedCount}) have been revoked. Please sign in again with your new password.`
              : 'For your security, all existing sessions have been revoked. Please sign in again with your new password.'
          }
          extra={
            <Space wrap>
              <Link href={ROUTES.LOGIN}>
                <Button type="primary">Sign In</Button>
              </Link>
            </Space>
          }
        />
      </AuthCardShell>
    );
  }

  return (
    <AuthCardShell
      title="Reset Password"
      subtitle="Choose a strong new password for your account."
      icon={<LockOutlined />}
    >
      <Flex vertical gap="middle">
        {errorMessage ? (
          <Alert
            type="error"
            showIcon
            title="Unable to reset password"
            description={errorMessage}
          />
        ) : (
          <Alert
            type="info"
            showIcon
            title="Security notice"
            description="Resetting your password will immediately sign out all existing active sessions."
          />
        )}

        <Form
          form={form}
          layout="vertical"
          onFinish={handleFinish}
          requiredMark={false}
          disabled={submitting}
        >
          <Form.Item
            label="New Password"
            name="password"
            rules={getAntdPasswordRules()}
            hasFeedback
          >
            <Input.Password
              prefix={<LockOutlined />}
              placeholder="Enter a strong password"
              autoComplete="new-password"
            />
          </Form.Item>

          <Form.Item
            label="Confirm New Password"
            name="confirmPassword"
            dependencies={['password']}
            rules={getConfirmPasswordRules(form.getFieldValue, 'password')}
            hasFeedback
          >
            <Input.Password
              prefix={<LockOutlined />}
              placeholder="Re-enter your new password"
              autoComplete="new-password"
            />
          </Form.Item>

          <Typography.Paragraph type="secondary">
            Password must be 8–128 characters and include uppercase, lowercase, a number, and a
            special character.
          </Typography.Paragraph>

          <Form.Item>
            <Button
              type="primary"
              htmlType="submit"
              size="large"
              block
              loading={submitting}
              disabled={submitting}
            >
              Reset Password
            </Button>
          </Form.Item>
        </Form>
      </Flex>
    </AuthCardShell>
  );
}
