'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Alert,
  Button,
  Card,
  Flex,
  Form,
  Input,
  Tabs,
  Tag,
  Typography,
} from 'antd';
import { KeyOutlined, LockOutlined, MailOutlined, SafetyCertificateOutlined } from '@ant-design/icons';
import { superAdminService } from '@/services/api/superAdminService';
import { useSuperAdminAuthStore } from '@/store/useSuperAdminAuthStore';

export default function SuperAdminLoginPage() {
  const router = useRouter();
  const setSession = useSuperAdminAuthStore((s) => s.setSession);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [mfaChallenge, setMfaChallenge] = useState(null);
  const [mfaMode, setMfaMode] = useState('totp');

  const handleLogin = async (values) => {
    setErrorMsg('');
    setSubmitting(true);
    try {
      const data = await superAdminService.login(values);
      if (data?.mfaRequired && data?.challengeToken) {
        setMfaChallenge({
          challengeToken: data.challengeToken,
          expiresAt: data.expiresAt,
        });
        return;
      }
      setSession(data);
      router.replace('/super-admin/dashboard');
    } catch (err) {
      setErrorMsg(
        err?.response?.data?.message ||
          'Authentication failed. Verify your platform admin credentials.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleMfaVerify = async (values) => {
    setErrorMsg('');
    setSubmitting(true);
    try {
      const payload = {
        challengeToken: mfaChallenge.challengeToken,
        ...(mfaMode === 'totp'
          ? { code: String(values.code || '').trim() }
          : { recoveryCode: String(values.recoveryCode || '').trim() }),
      };
      const data = await superAdminService.verifyMfaChallenge(payload);
      setSession(data);
      router.replace('/super-admin/dashboard');
    } catch (err) {
      setErrorMsg(
        err?.response?.data?.message ||
          'Verification failed. Check your code and try again.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Flex align="center" justify="center" style={{ minHeight: '100vh', background: '#0f172a', padding: 16 }}>
      <Card style={{ width: '100%', maxWidth: 440 }}>
        <Flex vertical gap="middle">
          <div>
            <Tag color="volcano">Isolated Platform Access</Tag>
            <Typography.Title level={3} style={{ marginTop: 8, marginBottom: 4 }}>
              {mfaChallenge ? 'Two-Factor Verification' : 'MailPulse Super Admin'}
            </Typography.Title>
            <Typography.Text type="secondary">
              {mfaChallenge
                ? 'Enter the 6-digit code from your authenticator app or a single-use recovery code.'
                : 'Sign in with your dedicated platform administrator credentials. Customer accounts cannot access this portal.'}
            </Typography.Text>
          </div>

          {errorMsg && <Alert type="error" showIcon title={errorMsg} />}

          {!mfaChallenge ? (
            <Form layout="vertical" onFinish={handleLogin}>
              <Form.Item
                name="email"
                label="Platform Admin Email"
                rules={[
                  { required: true, message: 'Email is required.' },
                  { type: 'email', message: 'Enter a valid email.' },
                ]}
              >
                <Input prefix={<MailOutlined />} placeholder="ops@mailpulse.internal" autoComplete="username" />
              </Form.Item>
              <Form.Item
                name="password"
                label="Password"
                rules={[{ required: true, message: 'Password is required.' }]}
              >
                <Input.Password prefix={<LockOutlined />} autoComplete="current-password" />
              </Form.Item>
              <Button type="primary" htmlType="submit" block loading={submitting}>
                Sign In to Platform Admin
              </Button>
            </Form>
          ) : (
            <Flex vertical gap="middle">
              <Tabs
                activeKey={mfaMode}
                onChange={(k) => {
                  setMfaMode(k);
                  setErrorMsg('');
                }}
                items={[
                  { key: 'totp', label: 'Authenticator Code' },
                  { key: 'recovery', label: 'Recovery Code' },
                ]}
              />

              <Form layout="vertical" onFinish={handleMfaVerify}>
                {mfaMode === 'totp' ? (
                  <Form.Item
                    name="code"
                    label="6-Digit Authenticator Code"
                    rules={[
                      { required: true, message: 'Enter your 6-digit code.' },
                      { pattern: /^\d{6}$/, message: 'Code must be exactly 6 digits.' },
                    ]}
                  >
                    <Input
                      prefix={<SafetyCertificateOutlined />}
                      placeholder="123456"
                      maxLength={6}
                      autoComplete="one-time-code"
                    />
                  </Form.Item>
                ) : (
                  <Form.Item
                    name="recoveryCode"
                    label="Single-Use Recovery Code"
                    rules={[{ required: true, message: 'Enter a recovery code.' }]}
                  >
                    <Input
                      prefix={<KeyOutlined />}
                      placeholder="XXXX-XXXX-XXXX"
                      autoComplete="off"
                    />
                  </Form.Item>
                )}

                <Flex vertical gap="small">
                  <Button type="primary" htmlType="submit" block loading={submitting}>
                    Verify & Sign In
                  </Button>
                  <Button
                    block
                    onClick={() => {
                      setMfaChallenge(null);
                      setErrorMsg('');
                      setMfaMode('totp');
                    }}
                  >
                    Back to Sign In
                  </Button>
                </Flex>
              </Form>
            </Flex>
          )}
        </Flex>
      </Card>
    </Flex>
  );
}
