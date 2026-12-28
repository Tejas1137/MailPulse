'use client';

import { useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Col,
  Divider,
  Flex,
  Modal,
  Row,
  Segmented,
  Select,
  Space,
  Tag,
  Typography,
  message,
} from 'antd';
import { useAuthStore } from '@/store/useAuthStore';
import { useBillingMutations, usePlans, useSubscription } from '@/hooks/useBilling';
import { getUserFriendlyErrorMessage } from '@/utils/handleApiError';
import BillingHeaderTabs from './BillingHeaderTabs';

const FEATURE_LABELS = {
  active_contacts: 'Active Contacts',
  emails_sent: 'Emails Sent / Period',
  campaign_sends: 'Campaign Sends / Period',
  team_members: 'Team Members',
  api_requests: 'API Requests / Period',
  email_templates: 'Email Templates',
  forms: 'Signup Forms',
  landing_pages: 'Landing Pages',
  storage_bytes: 'Asset Storage',
};

function formatLimit(key, ent) {
  if (!ent || ent.unlimited || ent.limitValue === null) return 'Unlimited';
  if (key === 'storage_bytes') {
    const mb = ent.limitValue / (1024 * 1024);
    return mb >= 1024 ? `${(mb / 1024).toFixed(1)} GB` : `${Math.round(mb)} MB`;
  }
  return Number(ent.limitValue).toLocaleString();
}

export default function BillingPlansView() {
  const [interval, setInterval] = useState('MONTHLY');
  const [currency, setCurrency] = useState('USD');
  const [messageApi, contextHolder] = message.useMessage();
  const membership = useAuthStore((s) => s.membership);
  const canManage = Boolean(membership?.role?.permissions?.organization?.manageBilling);

  const { data: plansData, isLoading, error } = usePlans();
  const { data: subData } = useSubscription();
  const { upgrade, downgrade, initDev } = useBillingMutations();

  const currentPlanCode = subData?.plan?.code || 'FREE';
  const currentSortOrder = subData?.plan?.sortOrder ?? 0;
  const hasSubscription = Boolean(subData?.subscription);

  const handleSelectPlan = (plan) => {
    const isUpgrade = plan.sortOrder >= currentSortOrder;
    Modal.confirm({
      title: hasSubscription
        ? `Request ${isUpgrade ? 'upgrade' : 'downgrade'} to ${plan.name}?`
        : `Initialize development ${plan.name} subscription?`,
      content:
        'Payment gateway checkout is not configured. No real charge will be executed and no payment receipt will be generated.',
      okText: hasSubscription ? 'Submit Change Request' : 'Initialize (Dev Only)',
      onOk: async () => {
        try {
          if (!hasSubscription) {
            await initDev.mutateAsync({
              planCode: plan.code,
              billingInterval: interval,
              currency,
              startTrial: plan.code !== 'FREE',
            });
            messageApi.success(`Development ${plan.name} subscription initialized.`);
          } else if (isUpgrade) {
            await upgrade.mutateAsync({ planCode: plan.code, billingInterval: interval, currency });
            messageApi.success(`Upgrade request to ${plan.name} recorded.`);
          } else {
            await downgrade.mutateAsync({ planCode: plan.code, billingInterval: interval, currency });
            messageApi.success(`Downgrade request to ${plan.name} recorded.`);
          }
        } catch (err) {
          messageApi.error(getUserFriendlyErrorMessage(err, 'Could not submit plan change request.'));
        }
      },
    });
  };

  return (
    <Space orientation="vertical" size="large" style={{ width: '100%' }}>
      {contextHolder}
      <BillingHeaderTabs
        title="Plans & Entitlements"
        subtitle="Compare configurable MailPulse plans and request upgrades or downgrades."
      />

      {error && (
        <Alert
          type="error"
          showIcon
          title={getUserFriendlyErrorMessage(error, 'Failed to load plans.')}
        />
      )}

      <Flex justify="space-between" align="center" wrap gap="middle">
        <Segmented
          value={interval}
          onChange={setInterval}
          options={[
            { label: 'Monthly', value: 'MONTHLY' },
            { label: 'Annual', value: 'ANNUAL' },
          ]}
        />
        <Space>
          <Typography.Text type="secondary">Display Currency:</Typography.Text>
          <Select
            value={currency}
            onChange={setCurrency}
            style={{ width: 120 }}
            options={[
              { value: 'USD', label: 'USD' },
              { value: 'INR', label: 'INR' },
            ]}
          />
        </Space>
      </Flex>

      <Row gutter={[16, 16]}>
        {(plansData?.items || []).map((plan) => {
          const isCurrent = plan.code === currentPlanCode;
          const price = (plan.prices || []).find(
            (p) => p.currency === currency && p.billingInterval === interval,
          );
          const isEnterprise = plan.code === 'ENTERPRISE';

          return (
            <Col xs={24} md={12} xl={6} key={plan.id}>
              <Card
                loading={isLoading}
                style={{ height: '100%' }}
                title={
                  <Space>
                    <span>{plan.name}</span>
                    {isCurrent && <Tag color="blue">Current</Tag>}
                  </Space>
                }
                extra={price?.isDevPlaceholder && <Tag>Dev Price</Tag>}
              >
                <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
                  <div>
                    <Typography.Title level={3} style={{ margin: 0 }}>
                      {isEnterprise ? 'Custom' : price?.displayAmount || '—'}
                    </Typography.Title>
                    <Typography.Text type="secondary">
                      {isEnterprise ? 'Contact sales' : `per ${interval === 'ANNUAL' ? 'year' : 'month'}`}
                    </Typography.Text>
                  </div>

                  <Typography.Text type="secondary">{plan.description}</Typography.Text>

                  <Divider titlePlacement="left" style={{ margin: '8px 0' }}>
                    Limits
                  </Divider>

                  <Space orientation="vertical" size={4} style={{ width: '100%' }}>
                    {(plan.entitlements || []).map((ent) => (
                      <Flex key={ent.featureKey} justify="space-between">
                        <Typography.Text type="secondary">
                          {FEATURE_LABELS[ent.featureKey] || ent.featureKey}
                        </Typography.Text>
                        <Typography.Text strong>
                          {formatLimit(ent.featureKey, ent)}
                        </Typography.Text>
                      </Flex>
                    ))}
                  </Space>

                  <Button
                    type={isCurrent ? 'default' : 'primary'}
                    block
                    disabled={isCurrent || !canManage}
                    onClick={() => handleSelectPlan(plan)}
                  >
                    {isCurrent
                      ? 'Current Plan'
                      : hasSubscription
                        ? plan.sortOrder > currentSortOrder
                          ? 'Request Upgrade'
                          : 'Request Downgrade'
                        : 'Initialize (Dev)'}
                  </Button>
                </Space>
              </Card>
            </Col>
          );
        })}
      </Row>
    </Space>
  );
}
