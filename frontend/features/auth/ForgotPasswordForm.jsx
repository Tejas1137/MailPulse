'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import { Alert, Button, Flex, Form, Input, Result } from 'antd';
import { ArrowLeftOutlined, MailOutlined } from '@ant-design/icons';
import { requestPasswordReset } from '@/services/api/authService';
import {
  applyFieldErrorsToForm,
  getUserFriendlyErrorMessage,
} from '@/utils/handleApiError';
import { ROUTES } from '@/constants/routes';
import AuthCardShell from './AuthCardShell';

export default function ForgotPasswordForm() {
  const [form] = Form.useForm();
  const inFlightRef = useRef(false);
  const [submitting, setSubmitting] = useState(false);
  const [submittedMessage, setSubmittedMessage] = useState(null);
  const [errorMessage, setErrorMessage] = useState(null);

  const handleFinish = async (values) => {
    if (inFlightRef.current) {
      return;
    }

    inFlightRef.current = true;
    setSubmitting(true);
    setErrorMessage(null);

    try {
      const response = await requestPasswordReset(values.email);
      form.resetFields();
      setSubmittedMessage(
        response?.data?.message ||
          'If an eligible account exists for that email address, password reset instructions will be sent.',
      );
    } catch (error) {
      applyFieldErrorsToForm(form, error, ['email']);
      setErrorMessage(
        getUserFriendlyErrorMessage(
          error,
          'We could not process your request right now. Please try again.',
        ),
      );
    } finally {
      inFlightRef.current = false;
      setSubmitting(false);
    }
  };

  if (submittedMessage) {
    return (
      <AuthCardShell title="Check your email" icon={<MailOutlined />}>
        <Result
          status="success"
          title="Request received"
          subTitle={submittedMessage}
          extra={
            <Link href={ROUTES.LOGIN}>
              <Button type="primary" icon={<ArrowLeftOutlined />}>
                Back to Sign In
              </Button>
            </Link>
          }
        />
      </AuthCardShell>
    );
  }

  return (
    <AuthCardShell
      title="Forgot password"
      subtitle="Enter your work email to receive password reset instructions."
      icon={<MailOutlined />}
    >
      <Flex vertical gap="middle">
        {errorMessage ? (
          <Alert
            type="error"
            showIcon
            title="Request failed"
            description={errorMessage}
          />
        ) : null}

        <Form
          form={form}
          layout="vertical"
          onFinish={handleFinish}
          requiredMark={false}
          disabled={submitting}
        >
          <Form.Item
            label="Work Email"
            name="email"
            rules={[
              { required: true, whitespace: true, message: 'Email is required.' },
              { type: 'email', message: 'Enter a valid email address.' },
            ]}
          >
            <Input
              prefix={<MailOutlined />}
              placeholder="you@company.com"
              autoComplete="email"
            />
          </Form.Item>

          <Form.Item>
            <Button
              type="primary"
              htmlType="submit"
              size="large"
              block
              loading={submitting}
              disabled={submitting}
            >
              Send Reset Instructions
            </Button>
          </Form.Item>
        </Form>

        <Flex justify="center">
          <Link href={ROUTES.LOGIN}>
            <Button type="link" icon={<ArrowLeftOutlined />}>
              Back to Sign In
            </Button>
          </Link>
        </Flex>
      </Flex>
    </AuthCardShell>
  );
}
