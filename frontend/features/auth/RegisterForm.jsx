'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Alert, Button, Col, Flex, Form, Input, Row, Typography } from 'antd';
import {
  BankOutlined,
  LockOutlined,
  MailOutlined,
  UserOutlined,
} from '@ant-design/icons';
import { registerUser } from '@/services/api/authService';
import { useAuthStore } from '@/store/useAuthStore';
import {
  applyFieldErrorsToForm,
  getUserFriendlyErrorMessage,
} from '@/utils/handleApiError';
import { ROUTES } from '@/constants/routes';
import {
  getAntdPasswordRules,
  getConfirmPasswordRules,
  nameFieldRules,
} from './authValidation';
import AuthCardShell from './AuthCardShell';

function getBrowserTimezone() {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return tz && typeof tz === 'string' ? tz : 'UTC';
  } catch {
    return 'UTC';
  }
}

export default function RegisterForm() {
  const router = useRouter();
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const setSession = useAuthStore((state) => state.setSession);

  const [form] = Form.useForm();
  const inFlightRef = useRef(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState(null);

  useEffect(() => {
    if (isAuthenticated) {
      router.replace(ROUTES.DASHBOARD);
    }
  }, [isAuthenticated, router]);

  const handleFinish = async (values) => {
    if (inFlightRef.current) {
      return;
    }

    inFlightRef.current = true;
    setSubmitting(true);
    setErrorMessage(null);

    try {
      const response = await registerUser({
        organizationName: values.organizationName,
        firstName: values.firstName,
        lastName: values.lastName,
        email: values.email,
        password: values.password,
        timezone: getBrowserTimezone(),
      });

      const data = response?.data;
      if (!data?.accessToken || !data?.user) {
        setErrorMessage('Account created, but we could not start your session. Please sign in.');
        return;
      }

      form.resetFields();
      setSession({
        accessToken: data.accessToken,
        user: data.user,
        organization: data.organization || null,
        membership: data.membership || null,
      });

      router.replace(ROUTES.DASHBOARD);
    } catch (error) {
      applyFieldErrorsToForm(form, error, [
        'organizationName',
        'firstName',
        'lastName',
        'email',
        'password',
      ]);
      setErrorMessage(
        getUserFriendlyErrorMessage(
          error,
          'We could not create your account. Please review your details and try again.',
        ),
      );
    } finally {
      inFlightRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <AuthCardShell
      title="Create your workspace"
      subtitle="Start managing email campaigns and growing your audience."
      icon={<BankOutlined />}
    >
      <Flex vertical gap="middle">
        {errorMessage ? (
          <Alert
            type="error"
            showIcon
            title="Registration failed"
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
            label="Organization Name"
            name="organizationName"
            rules={[
              { required: true, whitespace: true, message: 'Organization name is required.' },
              { min: 2, message: 'Organization name must be at least 2 characters long.' },
              { max: 150, message: 'Organization name must be at most 150 characters long.' },
            ]}
          >
            <Input
              prefix={<BankOutlined />}
              placeholder="Acme Marketing Inc."
              autoComplete="organization"
            />
          </Form.Item>

          <Row gutter={12}>
            <Col xs={24} sm={12}>
              <Form.Item
                label="First Name"
                name="firstName"
                rules={nameFieldRules('First name')}
              >
                <Input
                  prefix={<UserOutlined />}
                  placeholder="Jane"
                  autoComplete="given-name"
                />
              </Form.Item>
            </Col>
            <Col xs={24} sm={12}>
              <Form.Item
                label="Last Name"
                name="lastName"
                rules={nameFieldRules('Last name')}
              >
                <Input
                  prefix={<UserOutlined />}
                  placeholder="Doe"
                  autoComplete="family-name"
                />
              </Form.Item>
            </Col>
          </Row>

          <Form.Item
            label="Work Email"
            name="email"
            rules={[
              { required: true, whitespace: true, message: 'Email is required.' },
              { type: 'email', message: 'Enter a valid email address.' },
              { max: 255, message: 'Email address is too long.' },
            ]}
          >
            <Input
              prefix={<MailOutlined />}
              placeholder="jane@company.com"
              autoComplete="email"
            />
          </Form.Item>

          <Form.Item
            label="Password"
            name="password"
            rules={getAntdPasswordRules()}
            hasFeedback
          >
            <Input.Password
              prefix={<LockOutlined />}
              placeholder="Create a strong password"
              autoComplete="new-password"
            />
          </Form.Item>

          <Form.Item
            label="Confirm Password"
            name="confirmPassword"
            dependencies={['password']}
            rules={getConfirmPasswordRules(form.getFieldValue, 'password')}
            hasFeedback
          >
            <Input.Password
              prefix={<LockOutlined />}
              placeholder="Re-enter your password"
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
              Create Account
            </Button>
          </Form.Item>
        </Form>

        <Flex justify="center">
          <Typography.Text type="secondary">
            Already have an account? <Link href={ROUTES.LOGIN}>Sign in</Link>
          </Typography.Text>
        </Flex>
      </Flex>
    </AuthCardShell>
  );
}
