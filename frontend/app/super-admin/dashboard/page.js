'use client';

import { useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Col,
  DatePicker,
  Row,
  Space,
  Statistic,
  Typography,
} from 'antd';
import { ReloadOutlined } from '@ant-design/icons';
import { useQuery } from '@tanstack/react-query';
import SuperAdminLayout from '@/features/super-admin/components/SuperAdminLayout';
import { superAdminService } from '@/services/api/superAdminService';

const { RangePicker } = DatePicker;

export default function SuperAdminDashboardPage() {
  const [dateRange, setDateRange] = useState(null);

  const params =
    dateRange && dateRange[0] && dateRange[1]
      ? { from: dateRange[0].toISOString(), to: dateRange[1].toISOString() }
      : {};

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['super-admin', 'dashboard', params],
    queryFn: () => superAdminService.getDashboard(params),
  });

  const m = data?.metrics || {};
  const cards = [
    { label: 'Total Organizations', value: m.totalOrganizations ?? 0 },
    { label: 'Active Organizations', value: m.activeOrganizations ?? 0, color: '#52c41a' },
    { label: 'Suspended Organizations', value: m.suspendedOrganizations ?? 0, color: '#cf1322' },
    { label: 'Total Users', value: m.totalUsers ?? 0 },
    { label: 'Active Users', value: m.activeUsers ?? 0, color: '#52c41a' },
    { label: 'Total Campaigns', value: m.totalCampaigns ?? 0 },
    { label: 'Processing Campaigns', value: m.processingCampaigns ?? 0, color: '#1677ff' },
    { label: 'Emails Accepted by SMTP', value: m.emailsAcceptedBySmtp ?? 0, color: '#1677ff' },
    { label: 'Confirmed Delivered', value: m.emailsConfirmedDelivered ?? 0, color: '#52c41a' },
    { label: 'Bounce Events', value: m.bounceEvents ?? 0, color: '#d46b08' },
    { label: 'Complaint Events', value: m.complaintEvents ?? 0, color: '#cf1322' },
    { label: 'Active API Keys', value: m.totalApiKeys ?? 0 },
    { label: 'Pending Webhook Deliveries', value: m.pendingWebhookDeliveries ?? 0 },
    { label: 'Failed Background Jobs', value: m.failedBackgroundJobs ?? 0, color: m.failedBackgroundJobs > 0 ? '#cf1322' : undefined },
  ];

  return (
    <SuperAdminLayout>
      <Space orientation="vertical" size="large" style={{ width: '100%' }}>
        <Space style={{ justifyContent: 'space-between', width: '100%' }} wrap>
          <div>
            <Typography.Title level={3} style={{ margin: 0 }}>
              Platform Dashboard
            </Typography.Title>
            <Typography.Text type="secondary">
              Real database and BullMQ metrics across MailPulse.
            </Typography.Text>
          </div>
          <Space>
            <RangePicker onChange={setDateRange} />
            <Button icon={<ReloadOutlined />} onClick={() => refetch()}>
              Refresh
            </Button>
          </Space>
        </Space>

        {error && (
          <Alert type="error" showIcon title="Failed to load platform dashboard metrics." />
        )}

        <Alert
          type="info"
          showIcon
          title="Delivery Status Distinction"
          description={
            data?.deliveryNote ||
            'SMTP-accepted emails (SENT) are tracked separately from confirmed DELIVERED events.'
          }
        />

        <Row gutter={[16, 16]}>
          {cards.map((c) => (
            <Col xs={24} sm={12} lg={6} key={c.label}>
              <Card loading={isLoading} size="small">
                <Statistic
                  title={c.label}
                  value={c.value}
                  styles={c.color ? { content: { color: c.color } } : undefined}
                />
              </Card>
            </Col>
          ))}
        </Row>
      </Space>
    </SuperAdminLayout>
  );
}
