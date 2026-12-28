'use client';

import { useState } from 'react';
import {
  Alert,
  Card,
  Col,
  Progress,
  Row,
  Select,
  Space,
  Statistic,
  Table,
  Tag,
  Typography,
} from 'antd';
import dayjs from 'dayjs';
import { useUsageHistory, useUsageOverview } from '@/hooks/useBilling';
import { getUserFriendlyErrorMessage } from '@/utils/handleApiError';
import BillingHeaderTabs from './BillingHeaderTabs';

const METRIC_LABELS = {
  ACTIVE_CONTACTS: 'Active Contacts',
  EMAILS_SENT: 'Emails Accepted (SMTP)',
  CAMPAIGN_SENDS: 'Campaign Sends',
  TEAM_MEMBERS: 'Team Members',
  API_REQUESTS: 'API Requests',
  EMAIL_TEMPLATES: 'Email Templates',
  FORMS: 'Signup Forms',
  LANDING_PAGES: 'Landing Pages',
  STORAGE_BYTES: 'Asset Storage',
};

function formatValue(metricKey, val) {
  if (val === null || val === undefined) return 'Unlimited';
  if (metricKey === 'STORAGE_BYTES') {
    const mb = Number(val) / (1024 * 1024);
    return mb >= 1024 ? `${(mb / 1024).toFixed(2)} GB` : `${mb.toFixed(1)} MB`;
  }
  return Number(val).toLocaleString();
}

export default function BillingUsageView() {
  const [metricFilter, setMetricFilter] = useState(undefined);
  const [page, setPage] = useState(1);

  const { data: overview, isLoading, error } = useUsageOverview();
  const { data: history, isLoading: historyLoading } = useUsageHistory({
    metricKey: metricFilter,
    page,
    limit: 20,
  });

  const columns = [
    {
      title: 'Metric',
      dataIndex: 'metricKey',
      key: 'metricKey',
      render: (k) => <Tag>{METRIC_LABELS[k] || k}</Tag>,
    },
    {
      title: 'Quantity',
      dataIndex: 'quantity',
      key: 'quantity',
      render: (q, row) => formatValue(row.metricKey, q),
    },
    {
      title: 'Source',
      key: 'source',
      render: (_, r) => `${r.sourceType}${r.sourceId ? ` (${r.sourceId.slice(0, 8)}…)` : ''}`,
    },
    {
      title: 'Recorded At (UTC)',
      dataIndex: 'createdAt',
      key: 'createdAt',
      render: (v) => dayjs(v).format('MMM D, YYYY HH:mm:ss'),
    },
  ];

  return (
    <Space orientation="vertical" size="large" style={{ width: '100%' }}>
      <BillingHeaderTabs
        title="Usage & Quotas"
        subtitle="Track current resource consumption and auditable period usage against your plan limits."
      />

      {error && (
        <Alert
          type="error"
          showIcon
          title={getUserFriendlyErrorMessage(error, 'Failed to load usage overview.')}
        />
      )}

      {overview?.deliveryBreakdown && (
        <Card title="Email Acceptance vs Confirmed Delivery (Current Period)">
          <Row gutter={16}>
            <Col xs={24} md={12}>
              <Statistic
                title="Accepted by SMTP (EMAILS_SENT)"
                value={overview.deliveryBreakdown.emailsAcceptedBySmtp}
                styles={{ content: { color: '#1677ff' } }}
              />
            </Col>
            <Col xs={24} md={12}>
              <Statistic
                title="Confirmed Delivered Events"
                value={overview.deliveryBreakdown.emailsConfirmedDelivered}
                styles={{ content: { color: '#52c41a' } }}
              />
            </Col>
          </Row>
          <Typography.Text type="secondary" style={{ display: 'block', marginTop: 8 }}>
            {overview.deliveryBreakdown.note}
          </Typography.Text>
        </Card>
      )}

      <Row gutter={[16, 16]}>
        {(overview?.items || []).map((item) => (
          <Col xs={24} md={12} xl={8} key={item.metricKey}>
            <Card loading={isLoading} size="small">
              <Space orientation="vertical" style={{ width: '100%' }} size="small">
                <Space style={{ justifyContent: 'space-between', width: '100%' }}>
                  <Typography.Text strong>
                    {METRIC_LABELS[item.metricKey] || item.metricKey}
                  </Typography.Text>
                  {item.unlimited ? (
                    <Tag color="green">Unlimited</Tag>
                  ) : item.exceeded ? (
                    <Tag color="red">Over Limit</Tag>
                  ) : item.nearLimit ? (
                    <Tag color="orange">Near Limit</Tag>
                  ) : (
                    <Tag color="blue">{item.limitMode}</Tag>
                  )}
                </Space>

                <Typography.Title level={4} style={{ margin: 0 }}>
                  {formatValue(item.metricKey, item.current)}{' '}
                  <Typography.Text type="secondary" style={{ fontSize: 14, fontWeight: 400 }}>
                    / {item.unlimited ? 'Unlimited' : formatValue(item.metricKey, item.limit)}
                  </Typography.Text>
                </Typography.Title>

                {!item.unlimited && (
                  <Progress
                    percent={item.percent}
                    status={item.exceeded ? 'exception' : item.nearLimit ? 'active' : 'normal'}
                    size="small"
                  />
                )}
              </Space>
            </Card>
          </Col>
        ))}
      </Row>

      <Card
        title="Usage Audit History"
        extra={
          <Select
            allowClear
            placeholder="Filter by metric"
            style={{ width: 220 }}
            value={metricFilter}
            onChange={(val) => {
              setMetricFilter(val);
              setPage(1);
            }}
            options={Object.entries(METRIC_LABELS).map(([value, label]) => ({ value, label }))}
          />
        }
      >
        <Table
          rowKey="id"
          loading={historyLoading}
          columns={columns}
          dataSource={history?.items || []}
          pagination={{
            current: page,
            pageSize: 20,
            total: history?.pagination?.total || 0,
            onChange: setPage,
          }}
        />
      </Card>
    </Space>
  );
}
