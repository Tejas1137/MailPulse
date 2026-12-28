'use client';

import { useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Descriptions,
  Divider,
  Flex,
  Form,
  Input,
  Modal,
  Space,
  Table,
  Tabs,
  Tag,
  Typography,
  message,
} from 'antd';
import {
  CopyOutlined,
  SafetyCertificateOutlined,
} from '@ant-design/icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import dayjs from 'dayjs';
import SuperAdminLayout from '@/features/super-admin/components/SuperAdminLayout';
import { superAdminService } from '@/services/api/superAdminService';
import { useSuperAdminAuthStore } from '@/store/useSuperAdminAuthStore';

export default function SuperAdminSecurityPage() {
  const qc = useQueryClient();
  const [msgApi, holder] = message.useMessage();
  const setSession = useSuperAdminAuthStore((s) => s.setSession);
  const clearSession = useSuperAdminAuthStore((s) => s.clearSession);

  const [enrollStep, setEnrollStep] = useState(null); // null | 'password' | 'qr' | 'codes'
  const [enrollData, setEnrollData] = useState(null);
  const [recoveryCodesOnce, setRecoveryCodesOnce] = useState([]);
  const [busy, setBusy] = useState(false);

  const [regenOpen, setRegenOpen] = useState(false);
  const [disableOpen, setDisableOpen] = useState(false);
  const [disableMode, setDisableMode] = useState('totp');

  const mfaQ = useQuery({
    queryKey: ['super-admin', 'mfa-status'],
    queryFn: superAdminService.getMfaStatus,
  });

  const sessionsQ = useQuery({
    queryKey: ['super-admin', 'sessions'],
    queryFn: superAdminService.getSessions,
  });

  const copyCodes = async (codes) => {
    try {
      await navigator.clipboard.writeText(codes.join('\n'));
      msgApi.success('Recovery codes copied to clipboard.');
    } catch {
      msgApi.warning('Could not copy automatically. Please save these codes manually.');
    }
  };

  const handleStartEnroll = async (values) => {
    setBusy(true);
    try {
      const data = await superAdminService.startMfaEnrollment(values.currentPassword);
      setEnrollData(data);
      setEnrollStep('qr');
    } catch (err) {
      msgApi.error(err?.response?.data?.message || 'Could not start MFA enrollment.');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmEnroll = async (values) => {
    setBusy(true);
    try {
      const data = await superAdminService.confirmMfaEnrollment(values.code);
      if (data?.accessToken && data?.admin) {
        setSession(data);
      }
      setRecoveryCodesOnce(data.recoveryCodes || []);
      setEnrollData(null);
      setEnrollStep('codes');
      qc.invalidateQueries({ queryKey: ['super-admin', 'mfa-status'] });
      qc.invalidateQueries({ queryKey: ['super-admin', 'sessions'] });
      msgApi.success('MFA enabled successfully. Save your recovery codes now.');
    } catch (err) {
      msgApi.error(err?.response?.data?.message || 'Invalid verification code.');
    } finally {
      setBusy(false);
    }
  };

  const handleRegenerate = async (values) => {
    setBusy(true);
    try {
      const data = await superAdminService.regenerateRecoveryCodes(values);
      setRegenOpen(false);
      setRecoveryCodesOnce(data.recoveryCodes || []);
      setEnrollStep('codes');
      qc.invalidateQueries({ queryKey: ['super-admin', 'mfa-status'] });
      qc.invalidateQueries({ queryKey: ['super-admin', 'sessions'] });
      msgApi.success('Recovery codes regenerated. All old codes are now invalid.');
    } catch (err) {
      msgApi.error(err?.response?.data?.message || 'Could not regenerate recovery codes.');
    } finally {
      setBusy(false);
    }
  };

  const handleDisable = async (values) => {
    setBusy(true);
    try {
      await superAdminService.disableMfa({
        currentPassword: values.currentPassword,
        ...(disableMode === 'totp'
          ? { code: values.code }
          : { recoveryCode: values.recoveryCode }),
      });
      setDisableOpen(false);
      qc.invalidateQueries({ queryKey: ['super-admin', 'mfa-status'] });
      qc.invalidateQueries({ queryKey: ['super-admin', 'sessions'] });
      msgApi.success('MFA has been disabled.');
    } catch (err) {
      msgApi.error(err?.response?.data?.message || 'Could not disable MFA.');
    } finally {
      setBusy(false);
    }
  };

  const handleRevokeSession = async (sessionId) => {
    try {
      await superAdminService.revokeSession(sessionId);
      qc.invalidateQueries({ queryKey: ['super-admin', 'sessions'] });
      msgApi.success('Session revoked.');
    } catch {
      msgApi.error('Could not revoke session.');
    }
  };

  const handleLogoutAll = async () => {
    try {
      await superAdminService.logoutAll();
      clearSession();
    } catch {
      msgApi.error('Failed to revoke all sessions.');
    }
  };

  const status = mfaQ.data;

  return (
    <SuperAdminLayout>
      {holder}
      <Space orientation="vertical" size="large" style={{ width: '100%' }}>
        <Typography.Title level={3} style={{ margin: 0 }}>
          Security & Multi-Factor Authentication
        </Typography.Title>

        {status && !status.encryptionConfigured && (
          <Alert
            type="warning"
            showIcon
            title="MFA Encryption Key Not Configured"
            description="Set PLATFORM_ADMIN_MFA_ENCRYPTION_KEY (minimum 32 characters, separate from JWT keys) in the backend environment before enrolling or verifying TOTP."
          />
        )}

        <Card title="Authenticator App (TOTP) Status" loading={mfaQ.isLoading}>
          <Descriptions bordered column={{ xs: 1, md: 2 }}>
            <Descriptions.Item label="MFA Status">
              <Tag color={status?.mfaEnabled ? 'green' : 'orange'}>
                {status?.mfaEnabled ? 'ENABLED' : 'DISABLED'}
              </Tag>
            </Descriptions.Item>
            <Descriptions.Item label="Enrolled At">
              {status?.mfaEnrolledAt ? dayjs(status.mfaEnrolledAt).format('MMM D, YYYY HH:mm') : '—'}
            </Descriptions.Item>
            <Descriptions.Item label="Unused Recovery Codes">
              {status?.mfaEnabled
                ? `${status.remainingRecoveryCodes} / ${status.totalRecoveryCodes}`
                : '—'}
            </Descriptions.Item>
            <Descriptions.Item label="Encryption Key">
              <Tag color={status?.encryptionConfigured ? 'green' : 'red'}>
                {status?.encryptionConfigured ? 'Configured (AES-256-GCM)' : 'Missing'}
              </Tag>
            </Descriptions.Item>
          </Descriptions>

          <Space style={{ marginTop: 16 }} wrap>
            {!status?.mfaEnabled ? (
              <Button
                type="primary"
                icon={<SafetyCertificateOutlined />}
                disabled={!status?.encryptionConfigured}
                onClick={() => setEnrollStep('password')}
              >
                Enable MFA (TOTP)
              </Button>
            ) : (
              <>
                <Button onClick={() => setRegenOpen(true)}>
                  Regenerate Recovery Codes
                </Button>
                <Button danger onClick={() => setDisableOpen(true)}>
                  Disable MFA
                </Button>
              </>
            )}
          </Space>
        </Card>

        <Card
          title="Active Platform Admin Sessions"
          extra={
            <Button danger onClick={handleLogoutAll}>
              Sign Out All Devices
            </Button>
          }
        >
          <Table
            rowKey="id"
            loading={sessionsQ.isLoading}
            pagination={false}
            dataSource={sessionsQ.data || []}
            columns={[
              {
                title: 'Session',
                key: 'id',
                render: (_, r) => (
                  <Space>
                    <Typography.Text code>{r.id.slice(0, 8)}…</Typography.Text>
                    {r.current && <Tag color="blue">Current</Tag>}
                  </Space>
                ),
              },
              {
                title: 'Status',
                key: 'status',
                render: (_, r) => (
                  <Tag color={r.active ? 'green' : 'default'}>
                    {r.active ? 'Active' : r.revokedReason || 'Inactive'}
                  </Tag>
                ),
              },
              { title: 'IP', dataIndex: 'ipAddress', key: 'ip', render: (v) => v || '—' },
              {
                title: 'Last Used',
                dataIndex: 'lastUsedAt',
                key: 'lastUsedAt',
                render: (v) => (v ? dayjs(v).format('MMM D, YYYY HH:mm') : '—'),
              },
              {
                title: 'Action',
                key: 'action',
                render: (_, r) =>
                  r.active && !r.current ? (
                    <Button size="small" danger onClick={() => handleRevokeSession(r.id)}>
                      Revoke
                    </Button>
                  ) : null,
              },
            ]}
          />
        </Card>
      </Space>

      {/* Enroll Modal */}
      <Modal
        title={
          enrollStep === 'password'
            ? 'Verify Password to Start MFA Setup'
            : enrollStep === 'qr'
              ? 'Scan QR Code with Authenticator App'
              : 'Save Your One-Time Recovery Codes'
        }
        open={Boolean(enrollStep)}
        onCancel={() => {
          setEnrollStep(null);
          setEnrollData(null);
          setRecoveryCodesOnce([]);
        }}
        footer={null}
      >
        {enrollStep === 'password' && (
          <Form layout="vertical" onFinish={handleStartEnroll}>
            <Form.Item
              name="currentPassword"
              label="Current Platform Admin Password"
              rules={[{ required: true, message: 'Password is required.' }]}
            >
              <Input.Password autoComplete="current-password" />
            </Form.Item>
            <Button type="primary" htmlType="submit" block loading={busy}>
              Continue to QR Setup
            </Button>
          </Form>
        )}

        {enrollStep === 'qr' && enrollData && (
          <Flex vertical gap="middle" align="center">
            <img
              src={enrollData.qrCodeDataUrl}
              alt="MailPulse MFA QR Code"
              width={200}
              height={200}
              style={{ border: '1px solid #e5e7eb', borderRadius: 8 }}
            />
            <div style={{ textAlign: 'center', width: '100%' }}>
              <Typography.Text type="secondary">Manual setup key (Issuer: {enrollData.issuer}):</Typography.Text>
              <div>
                <Typography.Text code copyable>{enrollData.manualSecret}</Typography.Text>
              </div>
            </div>
            <Divider style={{ margin: '4px 0' }} />
            <Form layout="vertical" style={{ width: '100%' }} onFinish={handleConfirmEnroll}>
              <Form.Item
                name="code"
                label="Enter 6-digit code from app to confirm"
                rules={[
                  { required: true, message: 'Enter the 6-digit code.' },
                  { pattern: /^\d{6}$/, message: 'Must be exactly 6 digits.' },
                ]}
              >
                <Input placeholder="123456" maxLength={6} autoComplete="one-time-code" />
              </Form.Item>
              <Button type="primary" htmlType="submit" block loading={busy}>
                Verify & Enable MFA
              </Button>
            </Form>
          </Flex>
        )}

        {enrollStep === 'codes' && (
          <Flex vertical gap="middle">
            <Alert
              type="warning"
              showIcon
              title="Shown only once"
              description="Store these recovery codes in a password manager. Each code can be used once if you lose access to your authenticator app."
            />
            <Card size="small">
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                {recoveryCodesOnce.map((code) => (
                  <Typography.Text code key={code}>{code}</Typography.Text>
                ))}
              </div>
            </Card>
            <Space>
              <Button icon={<CopyOutlined />} onClick={() => copyCodes(recoveryCodesOnce)}>
                Copy All Codes
              </Button>
              <Button
                type="primary"
                onClick={() => {
                  setEnrollStep(null);
                  setRecoveryCodesOnce([]);
                }}
              >
                I Have Saved Them
              </Button>
            </Space>
          </Flex>
        )}
      </Modal>

      {/* Regenerate Recovery Codes Modal */}
      <Modal
        title="Regenerate Recovery Codes"
        open={regenOpen}
        onCancel={() => setRegenOpen(false)}
        footer={null}
      >
        <Alert
          type="warning"
          showIcon
          style={{ marginBottom: 16 }}
          title="All existing recovery codes will be invalidated immediately."
        />
        <Form layout="vertical" onFinish={handleRegenerate}>
          <Form.Item name="currentPassword" label="Current Password" rules={[{ required: true }]}>
            <Input.Password />
          </Form.Item>
          <Form.Item
            name="code"
            label="6-Digit Authenticator Code"
            rules={[{ required: true }, { pattern: /^\d{6}$/, message: 'Must be 6 digits.' }]}
          >
            <Input maxLength={6} />
          </Form.Item>
          <Button type="primary" htmlType="submit" block loading={busy}>
            Regenerate Codes
          </Button>
        </Form>
      </Modal>

      {/* Disable MFA Modal */}
      <Modal
        title="Disable Multi-Factor Authentication"
        open={disableOpen}
        onCancel={() => setDisableOpen(false)}
        footer={null}
      >
        <Tabs
          activeKey={disableMode}
          onChange={setDisableMode}
          items={[
            { key: 'totp', label: 'Authenticator Code' },
            { key: 'recovery', label: 'Recovery Code' },
          ]}
        />
        <Form layout="vertical" onFinish={handleDisable}>
          <Form.Item name="currentPassword" label="Current Password" rules={[{ required: true }]}>
            <Input.Password />
          </Form.Item>
          {disableMode === 'totp' ? (
            <Form.Item
              name="code"
              label="6-Digit Authenticator Code"
              rules={[{ required: true }, { pattern: /^\d{6}$/, message: 'Must be 6 digits.' }]}
            >
              <Input maxLength={6} />
            </Form.Item>
          ) : (
            <Form.Item name="recoveryCode" label="Recovery Code" rules={[{ required: true }]}>
              <Input placeholder="XXXX-XXXX-XXXX" />
            </Form.Item>
          )}
          <Button danger type="primary" htmlType="submit" block loading={busy}>
            Disable MFA
          </Button>
        </Form>
      </Modal>
    </SuperAdminLayout>
  );
}
