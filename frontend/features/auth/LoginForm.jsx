'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Alert,
  Button,
  Card,
  Divider,
  Flex,
  Form,
  Input,
  Space,
  Tag,
  Typography,
} from 'antd';
import {
  ArrowLeftOutlined,
  ArrowRightOutlined,
  LockOutlined,
  MailOutlined,
  TeamOutlined,
} from '@ant-design/icons';
import { loginUser } from '@/services/api/authService';
import { useAuthStore } from '@/store/useAuthStore';
import {
  applyFieldErrorsToForm,
  getUserFriendlyErrorMessage,
} from '@/utils/handleApiError';
import { ROUTES } from '@/constants/routes';
import AuthCardShell from './AuthCardShell';

export default function LoginForm() {
  const router = useRouter();
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const setSession = useAuthStore((state) => state.setSession);

  const [form] = Form.useForm();
  const inFlightRef = useRef(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState(null);

  // Kept strictly in component memory only during multi-organization selection;
  // cleared immediately on cancel or successful authentication.
  const [orgSelection, setOrgSelection] = useState(null);
  const [pendingCredentials, setPendingCredentials] = useState(null);

  useEffect(() => {
    if (isAuthenticated) {
      router.replace(ROUTES.DASHBOARD);
    }
  }, [isAuthenticated, router]);

  const clearPendingCredentials = () => {
    setOrgSelection(null);
    setPendingCredentials(null);
    setErrorMessage(null);
  };

  const executeLogin = async (credentials) => {
    if (inFlightRef.current) {
      return;
    }

    inFlightRef.current = true;
    setSubmitting(true);
    setErrorMessage(null);

    try {
      const response = await loginUser(credentials);
      const data = response?.data;

      if (data?.requiresOrganizationSelection && Array.isArray(data.organizations)) {
        setPendingCredentials({
          email: credentials.email,
          password: credentials.password,
        });
        setOrgSelection(data.organizations);
        return;
      }

      if (!data?.accessToken || !data?.user) {
        setErrorMessage('Unable to complete sign in. Please try again.');
        return;
      }

      setPendingCredentials(null);
      setOrgSelection(null);
      form.resetFields();

      setSession({
        accessToken: data.accessToken,
        user: data.user,
        organization: data.organization || null,
        membership: data.membership || null,
      });

      router.replace(ROUTES.DASHBOARD);
    } catch (error) {
      applyFieldErrorsToForm(form, error, ['email', 'password']);
      setErrorMessage(
        getUserFriendlyErrorMessage(
          error,
          'Invalid email or password. Please try again.',
        ),
      );
    } finally {
      inFlightRef.current = false;
      setSubmitting(false);
    }
  };

  const handleFinish = async (values) => {
    await executeLogin({
      email: values.email,
      password: values.password,
    });
  };

  const handleSelectOrganization = async (organizationId) => {
    if (!pendingCredentials) {
      clearPendingCredentials();
      return;
    }

    await executeLogin({
      email: pendingCredentials.email,
      password: pendingCredentials.password,
      organizationId,
    });
  };

  if (orgSelection) {
    return (
      <AuthCardShell
        title="Select Organization"
        subtitle="Your account belongs to multiple organizations. Choose one to continue."
        icon={<TeamOutlined />}
      >
        <Flex vertical gap="middle">
          {errorMessage ? (
            <Alert
              type="error"
              showIcon
              title="Unable to sign in"
              description={errorMessage}
            />
          ) : null}

          <Flex vertical gap="small">
            {orgSelection.map((org) => (
              <Card key={org.id} size="small">
                <Flex align="center" justify="space-between" gap="middle" wrap="wrap">
                  <Space orientation="vertical" size={0}>
                    <Typography.Text strong>{org.name}</Typography.Text>
                    {org.role?.name ? (
                      <Tag color="geekblue">{org.role.name}</Tag>
                    ) : null}
                  </Space>
                  <Button
                    type="primary"
                    icon={<ArrowRightOutlined />}
                    iconPlacement="end"
                    loading={submitting}
                    disabled={submitting}
                    onClick={() => handleSelectOrganization(org.id)}
                  >
                    Continue
                  </Button>
                </Flex>
              </Card>
            ))}
          </Flex>

          <Button
            icon={<ArrowLeftOutlined />}
            disabled={submitting}
            onClick={clearPendingCredentials}
          >
            Back to Sign In
          </Button>
        </Flex>
      </AuthCardShell>
    );
  }

  return (
    <AuthCardShell
      title="Sign in to MailPulse"
      subtitle="Access your organization workspace and email campaigns."
      icon={<LockOutlined />}
    >
      <Flex vertical gap="middle">
        {errorMessage ? (
          <Alert
            type="error"
            showIcon
            title="Sign in failed"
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

          <Form.Item
            label="Password"
            name="password"
            rules={[{ required: true, message: 'Password is required.' }]}
          >
            <Input.Password
              prefix={<LockOutlined />}
              placeholder="Enter your password"
              autoComplete="current-password"
            />
          </Form.Item>

          <Flex justify="flex-end">
            <Link href={ROUTES.FORGOT_PASSWORD}>Forgot password?</Link>
          </Flex>

          <Divider plain />

          <Form.Item>
            <Button
              type="primary"
              htmlType="submit"
              size="large"
              block
              loading={submitting}
              disabled={submitting}
            >
              Sign In
            </Button>
          </Form.Item>
        </Form>

        <Flex justify="center">
          <Typography.Text type="secondary">
            New to MailPulse?{' '}
            <Link href={ROUTES.REGISTER}>Create an account</Link>
          </Typography.Text>
        </Flex>
      </Flex>
    </AuthCardShell>
  );
}
