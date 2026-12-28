'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import {
  Alert,
  Button,
  Card,
  Col,
  Descriptions,
  Form,
  Input,
  Modal,
  Row,
  Select,
  Space,
  Tag,
  Typography,
  message,
} from 'antd';
import dayjs from 'dayjs';
import { useAuthStore } from '@/store/useAuthStore';
import { ROUTES } from '@/constants/routes';
import { useBillingMutations, useSubscription } from '@/hooks/useBilling';
import { getUserFriendlyErrorMessage } from '@/utils/handleApiError';
import BillingHeaderTabs from './BillingHeaderTabs';

const STATUS_COLOR = {
  TRIALING: 'blue',
  ACTIVE: 'green',
  PAST_DUE: 'orange',
  SUSPENDED: 'red',
  EXPIRED: 'red',
  CANCELED: 'default',
};

const CURRENCY_OPTIONS = [
  { value: 'USD', label: 'USD — US Dollar' },
  { value: 'INR', label: 'INR — Indian Rupee' },
  { value: 'EUR', label: 'EUR — Euro' },
  { value: 'GBP', label: 'GBP — British Pound' },
];

export default function BillingOverviewView() {
  const [form] = Form.useForm();
  const [messageApi, contextHolder] = message.useMessage();
  const membership = useAuthStore((s) => s.membership);
  const canManage = Boolean(membership?.role?.permissions?.organization?.manageBilling);

  const { data, isLoading, error } = useSubscription();
  const { updateProfile, initDev, cancel, reactivate } = useBillingMutations();

  useEffect(() => {
    if (data?.organization) {
      form.setFieldsValue({
        billingName: data.organization.billingName || data.organization.name || '',
        billingEmail: data.organization.billingEmail || '',
        country: data.organization.country || undefined,
        addressLine1: data.organization.addressLine1 || '',
        addressLine2: data.organization.addressLine2 || '',
        city: data.organization.city || '',
        state: data.organization.state || '',
        postalCode: data.organization.postalCode || '',
        taxId: data.organization.taxId || '',
        currency: data.organization.currency || 'USD',
        language: data.organization.language || 'en',
        timezone: data.organization.timezone || 'UTC',
      });
    }
  }, [data, form]);

  const sub = data?.subscription;
  const plan = data?.plan;
  const eff = data?.effectiveStatus;
  const tz = data?.organization?.timezone || 'UTC';

  const fmtDate = (iso) => (iso ? `${dayjs(iso).format('MMM D, YYYY HH:mm')} UTC` : '—');

  const handleSaveProfile = async (values) => {
    try {
      await updateProfile.mutateAsync(values);
      messageApi.success('Billing profile updated.');
    } catch (err) {
      messageApi.error(getUserFriendlyErrorMessage(err, 'Could not update billing profile.'));
    }
  };

  const handleInitDev = async () => {
    try {
      await initDev.mutateAsync({
        planCode: 'FREE',
        billingInterval: 'MONTHLY',
        currency: data?.organization?.currency || 'USD',
        startTrial: false,
      });
      messageApi.success('Development Free subscription initialized.');
    } catch (err) {
      messageApi.error(getUserFriendlyErrorMessage(err, 'Could not initialize subscription.'));
    }
  };

  const handleCancel = (immediate) => {
    Modal.confirm({
      title: immediate ? 'Cancel subscription immediately?' : 'Schedule cancellation at period end?',
      content: immediate
        ? 'New restricted writes will be blocked immediately. Existing data remains accessible for viewing and export.'
        : 'Your plan remains active until the end of the current billing period.',
      okText: immediate ? 'Cancel Immediately' : 'Cancel at Period End',
      okButtonProps: { danger: true },
      onOk: async () => {
        try {
          await cancel.mutateAsync({ immediate });
          messageApi.success(immediate ? 'Subscription canceled.' : 'Cancellation scheduled.');
        } catch (err) {
          messageApi.error(getUserFriendlyErrorMessage(err, 'Could not cancel subscription.'));
        }
      },
    });
  };

  const handleReactivate = async () => {
    try {
      await reactivate.mutateAsync();
      messageApi.success('Scheduled cancellation withdrawn.');
    } catch (err) {
      messageApi.error(getUserFriendlyErrorMessage(err, 'Could not reactivate subscription.'));
    }
  };

  return (
    <Space orientation="vertical" size="large" style={{ width: '100%' }}>
      {contextHolder}
      <BillingHeaderTabs
        title="Billing & Subscription"
        subtitle="Manage your workspace plan, billing profile, trial status, and renewal preferences."
      />

      {error && (
        <Alert
          type="error"
          showIcon
          title={getUserFriendlyErrorMessage(error, 'Failed to load subscription details.')}
        />
      )}

      {eff?.inGracePeriod && (
        <Alert
          type="warning"
          showIcon
          title="Subscription is in a grace period"
          description={`Payment is past due. Grace period ends ${fmtDate(eff.gracePeriodEndsAt)}.`}
        />
      )}

      {eff?.isRestricted && (
        <Alert
          type="error"
          showIcon
          title={`Subscription is ${eff.status}`}
          description="New resource creation is paused while your subscription is inactive. All existing data remains available for viewing and export."
        />
      )}

      <Card
        title="Current Subscription"
        loading={isLoading}
        extra={
          <Space>
            <Link href={ROUTES.BILLING_PLANS}>
              <Button type="primary">Compare Plans</Button>
            </Link>
            <Link href={ROUTES.BILLING_USAGE}>
              <Button>View Usage</Button>
            </Link>
          </Space>
        }
      >
        <Descriptions bordered column={{ xs: 1, md: 2 }}>
          <Descriptions.Item label="Plan">
            <Space>
              <Typography.Text strong>{plan?.name || 'Free'}</Typography.Text>
              <Tag>{plan?.code || 'FREE'}</Tag>
            </Space>
          </Descriptions.Item>
          <Descriptions.Item label="Status">
            <Tag color={STATUS_COLOR[eff?.status || sub?.status || 'ACTIVE'] || 'default'}>
              {eff?.status || sub?.status || 'ACTIVE (Default Free)'}
            </Tag>
            {sub?.cancelAtPeriodEnd && <Tag color="orange">Cancels at period end</Tag>}
          </Descriptions.Item>
          <Descriptions.Item label="Billing Interval">
            {sub?.billingInterval || 'MONTHLY'}
          </Descriptions.Item>
          <Descriptions.Item label="Price (Dev Placeholder)">
            {sub ? sub.displayAmount : '—'}
          </Descriptions.Item>
          <Descriptions.Item label="Current Period (UTC)">
            {sub
              ? `${fmtDate(sub.currentPeriodStartsAt)} → ${fmtDate(sub.currentPeriodEndsAt)}`
              : 'Calendar month (UTC)'}
          </Descriptions.Item>
          <Descriptions.Item label="Organization Timezone">{tz}</Descriptions.Item>
          {sub?.trialEndsAt && (
            <Descriptions.Item label="Trial Ends">{fmtDate(sub.trialEndsAt)}</Descriptions.Item>
          )}
          {sub?.gracePeriodEndsAt && (
            <Descriptions.Item label="Grace Period Ends">
              {fmtDate(sub.gracePeriodEndsAt)}
            </Descriptions.Item>
          )}
        </Descriptions>

        {canManage && (
          <Space style={{ marginTop: 16 }} wrap>
            {!sub && (
              <Button onClick={handleInitDev} loading={initDev.isPending}>
                Initialize Dev Free Subscription
              </Button>
            )}
            {sub && sub.cancelAtPeriodEnd && (
              <Button type="primary" onClick={handleReactivate} loading={reactivate.isPending}>
                Reactivate Subscription
              </Button>
            )}
            {sub && !sub.cancelAtPeriodEnd && sub.status !== 'CANCELED' && (
              <>
                <Button danger onClick={() => handleCancel(false)} loading={cancel.isPending}>
                  Cancel at Period End
                </Button>
                <Button danger type="text" onClick={() => handleCancel(true)} loading={cancel.isPending}>
                  Cancel Immediately
                </Button>
              </>
            )}
          </Space>
        )}
      </Card>

      {Array.isArray(data?.pendingChangeRequests) && data.pendingChangeRequests.length > 0 && (
        <Card title="Pending Plan Change Requests">
          <Space orientation="vertical" style={{ width: '100%' }}>
            {data.pendingChangeRequests.map((req) => (
              <Alert
                key={req.id}
                type="info"
                showIcon
                title={`${req.changeType}: ${req.fromPlan?.name || ''} → ${req.toPlan?.name || ''}`}
                description={req.notes || 'Pending payment gateway configuration.'}
              />
            ))}
          </Space>
        </Card>
      )}

      <Card title="Organization Billing Profile">
        <Form form={form} layout="vertical" onFinish={handleSaveProfile} disabled={!canManage}>
          <Row gutter={16}>
            <Col xs={24} md={12}>
              <Form.Item name="billingName" label="Billing Name">
                <Input placeholder="Company / Legal Entity Name" />
              </Form.Item>
            </Col>
            <Col xs={24} md={12}>
              <Form.Item name="billingEmail" label="Billing Email">
                <Input placeholder="billing@company.com" />
              </Form.Item>
            </Col>
            <Col xs={24} md={8}>
              <Form.Item name="country" label="Country (ISO-2)">
                <Input placeholder="US, IN, GB..." maxLength={2} />
              </Form.Item>
            </Col>
            <Col xs={24} md={8}>
              <Form.Item name="currency" label="Currency">
                <Select options={CURRENCY_OPTIONS} />
              </Form.Item>
            </Col>
            <Col xs={24} md={8}>
              <Form.Item name="timezone" label="IANA Timezone">
                <Input placeholder="UTC, Asia/Kolkata, America/New_York" />
              </Form.Item>
            </Col>
            <Col xs={24} md={12}>
              <Form.Item name="addressLine1" label="Address Line 1">
                <Input />
              </Form.Item>
            </Col>
            <Col xs={24} md={12}>
              <Form.Item name="addressLine2" label="Address Line 2">
                <Input />
              </Form.Item>
            </Col>
            <Col xs={24} md={8}>
              <Form.Item name="city" label="City">
                <Input />
              </Form.Item>
            </Col>
            <Col xs={24} md={8}>
              <Form.Item name="state" label="State / Province">
                <Input />
              </Form.Item>
            </Col>
            <Col xs={24} md={8}>
              <Form.Item name="postalCode" label="Postal Code">
                <Input />
              </Form.Item>
            </Col>
            <Col xs={24} md={12}>
              <Form.Item name="taxId" label="Tax Registration ID (Optional)">
                <Input placeholder="VAT / GSTIN / EIN" />
              </Form.Item>
            </Col>
            <Col xs={24} md={12}>
              <Form.Item name="language" label="Language">
                <Input placeholder="en" />
              </Form.Item>
            </Col>
          </Row>
          {canManage ? (
            <Button type="primary" htmlType="submit" loading={updateProfile.isPending}>
              Save Billing Profile
            </Button>
          ) : (
            <Typography.Text type="secondary">
              Only organization owners with billing permission can modify billing settings.
            </Typography.Text>
          )}
        </Form>
      </Card>
    </Space>
  );
}
