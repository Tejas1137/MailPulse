'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  Alert,
  Button,
  Descriptions,
  Flex,
  Form,
  Input,
  Result,
  Segmented,
  Space,
  Typography,
} from 'antd';
import {
  CheckCircleOutlined,
  LockOutlined,
  TeamOutlined,
  UserOutlined,
} from '@ant-design/icons';
import { acceptOrganizationInvitation } from '@/services/api/authService';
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

const MODE_EXISTING = 'existing';
const MODE_NEW = 'new';

export default function AcceptInvitationForm() {
  const searchParams = useSearchParams();
  const rawToken = searchParams.get('token');
  const token = typeof rawToken === 'string' ? rawToken.trim() : '';

  const [mode, setMode] = useState(MODE_EXISTING);
  const [form] = Form.useForm();
  const inFlightRef = useRef(false);
  const [submitting, setSubmitting] = useState(false);
  const [successData, setSuccessData] = useState(null);
  const [errorMessage, setErrorMessage] = useState(null);
  const [suggestNewUserMode, setSuggestNewUserMode] = useState(false);

  const handleModeChange = (nextMode) => {
    setMode(nextMode);
    setErrorMessage(null);
    setSuggestNewUserMode(false);
    form.resetFields();
  };

  const handleAcceptExisting = async () => {
    if (!token || inFlightRef.current || successData) {
      return;
    }

    inFlightRef.current = true;
    setSubmitting(true);
    setErrorMessage(null);
    setSuggestNewUserMode(false);

    try {
      const response = await acceptOrganizationInvitation({ token });
      setSuccessData(response?.data || { accepted: true });
    } catch (error) {
      const message = getUserFriendlyErrorMessage(
        error,
        'Unable to accept this invitation. It may be invalid, expired, revoked, or already used.',
      );
      setErrorMessage(message);

      if (
        error?.status === 400 &&
        /firstName|lastName|password|New users/i.test(message)
      ) {
        setSuggestNewUserMode(true);
      }
    } finally {
      inFlightRef.current = false;
      setSubmitting(false);
    }
  };

  const handleAcceptNewUser = async (values) => {
    if (!token || inFlightRef.current || successData) {
      return;
    }

    inFlightRef.current = true;
    setSubmitting(true);
    setErrorMessage(null);

    try {
      const response = await acceptOrganizationInvitation({
        token,
        firstName: values.firstName,
        lastName: values.lastName,
        password: values.password,
      });
      form.resetFields();
      setSuccessData(response?.data || { accepted: true, isNewUser: true });
    } catch (error) {
      applyFieldErrorsToForm(form, error, ['firstName', 'lastName', 'password']);
      setErrorMessage(
        getUserFriendlyErrorMessage(
          error,
          'Unable to accept this invitation. It may be invalid, expired, revoked, or already used.',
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
        title="Accept Invitation"
        subtitle="Join an organization workspace."
        icon={<TeamOutlined />}
      >
        <Result
          status="warning"
          title="Invitation link is incomplete"
          subTitle="No invitation token was found in this link. Please open the full link from your invitation email."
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
    const alreadyMember = Boolean(successData.alreadyMember);
    const organizationName = successData.organization?.name || null;
    const roleName = successData.role?.name || null;

    return (
      <AuthCardShell
        title="Invitation Accepted"
        icon={<CheckCircleOutlined />}
      >
        <Result
          status="success"
          title={
            alreadyMember
              ? 'You are already a member'
              : 'Welcome to the organization'
          }
          subTitle={
            alreadyMember
              ? 'Your account already has active access to this organization.'
              : 'Your invitation has been accepted and your membership is now active. You can return to the home page to continue.'
          }
          extra={
            <Space wrap>
              <Link href={ROUTES.LOGIN}>
                <Button type="primary">Sign In</Button>
              </Link>
            </Space>
          }
        />

        {organizationName || roleName ? (
          <Descriptions column={1} size="small" bordered>
            {organizationName ? (
              <Descriptions.Item label="Organization">{organizationName}</Descriptions.Item>
            ) : null}
            {roleName ? (
              <Descriptions.Item label="Assigned Role">{roleName}</Descriptions.Item>
            ) : null}
          </Descriptions>
        ) : null}
      </AuthCardShell>
    );
  }

  return (
    <AuthCardShell
      title="Accept Organization Invitation"
      subtitle="Choose how you would like to join this workspace."
      icon={<TeamOutlined />}
    >
      <Flex vertical gap="middle">
        <Segmented
          block
          value={mode}
          onChange={handleModeChange}
          disabled={submitting}
          options={[
            { label: 'I already have an account', value: MODE_EXISTING },
            { label: 'I am new to this platform', value: MODE_NEW },
          ]}
        />

        {errorMessage ? (
          <Alert
            type="error"
            showIcon
            title="Could not accept invitation"
            description={errorMessage}
            action={
              suggestNewUserMode ? (
                <Button
                  size="small"
                  type="primary"
                  onClick={() => handleModeChange(MODE_NEW)}
                >
                  Create Account
                </Button>
              ) : null
            }
          />
        ) : null}

        {mode === MODE_EXISTING ? (
          <Flex vertical gap="middle">
            <Alert
              type="info"
              showIcon
              title="Accept with your existing account"
              description="If your invited email address already has an account, click below to add this organization membership to your account."
            />
            <Button
              type="primary"
              size="large"
              block
              loading={submitting}
              disabled={submitting}
              onClick={handleAcceptExisting}
              icon={<CheckCircleOutlined />}
            >
              Accept Invitation
            </Button>
          </Flex>
        ) : (
          <Form
            form={form}
            layout="vertical"
            onFinish={handleAcceptNewUser}
            requiredMark={false}
            disabled={submitting}
          >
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
                Create Account &amp; Accept Invitation
              </Button>
            </Form.Item>
          </Form>
        )}
      </Flex>
    </AuthCardShell>
  );
}
