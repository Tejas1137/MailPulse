'use client';

import { useState } from 'react';
import {
  Alert,
  App,
  Button,
  Card,
  Col,
  DatePicker,
  Empty,
  Flex,
  Input,
  Row,
  Select,
  Space,
  Statistic,
  Table,
  Tag,
  Typography,
} from 'antd';
import { DownloadOutlined, ReloadOutlined, SearchOutlined } from '@ant-design/icons';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useCampaignActivity, useCampaignAnalytics } from '@/hooks/useCampaigns';
import { downloadCampaignAnalyticsCsv } from '@/services/api/campaignService';
import { formatDateTime } from '@/utils/formatDate';
import { getUserFriendlyErrorMessage } from '@/utils/handleApiError';

const EVENT_COLORS = {
  SENT: 'blue',
  DELIVERED: 'success',
  OPENED: 'cyan',
  CLICKED: 'purple',
  BOUNCED: 'error',
  COMPLAINED: 'volcano',
  UNSUBSCRIBED: 'gold',
  FAILED: 'red',
  QUEUED: 'default',
};

function fmtRate(rate) {
  return rate === null || rate === undefined ? 'N/A' : `${rate}%`;
}

export default function CampaignAnalyticsPanel({ campaignId }) {
  const { notification } = App.useApp();
  const [dateRange, setDateRange] = useState(null);
  const [eventFilter, setEventFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  const startDate = dateRange?.[0] ? dateRange[0].format('YYYY-MM-DD') : undefined;
  const endDate = dateRange?.[1] ? dateRange[1].format('YYYY-MM-DD') : undefined;

  const { data: analytics, isFetching, refetch } = useCampaignAnalytics(campaignId, {
    startDate,
    endDate,
  });
  const { data: activity, isLoading: activityLoading } = useCampaignActivity(campaignId, {
    page,
    limit: 15,
    eventType: eventFilter,
    search,
    startDate,
    endDate,
  });

  const s = analytics?.summary || {};
  const bounceData = [
    { name: 'Hard Bounce', count: analytics?.bounceBreakdown?.HARD_BOUNCE ?? 0 },
    { name: 'Soft Bounce', count: analytics?.bounceBreakdown?.SOFT_BOUNCE ?? 0 },
    { name: 'Unknown', count: analytics?.bounceBreakdown?.UNKNOWN_BOUNCE ?? 0 },
  ];

  const handleExport = async () => {
    try {
      await downloadCampaignAnalyticsCsv(campaignId, { startDate, endDate });
    } catch (err) {
      notification.error({
        title: 'Export failed',
        description: getUserFriendlyErrorMessage(err),
        placement: 'topRight',
      });
    }
  };

  const activityColumns = [
    {
      title: 'Event',
      dataIndex: 'eventType',
      key: 'eventType',
      width: 130,
      render: (t, r) => (
        <Space size={4}>
          <Tag color={EVENT_COLORS[t] || 'default'}>{t}</Tag>
          {r.bounceType ? <Tag>{r.bounceType}</Tag> : null}
        </Space>
      ),
    },
    { title: 'Email', dataIndex: 'email', key: 'email', ellipsis: true },
    {
      title: 'Occurred (UTC)',
      dataIndex: 'occurredAt',
      key: 'occurredAt',
      width: 165,
      render: (v) => formatDateTime(v, 'YYYY-MM-DD HH:mm:ss'),
    },
  ];

  return (
    <Card
      title="Delivery Tracking & Campaign Analytics"
      extra={
        <Space wrap>
          <DatePicker.RangePicker
            value={dateRange}
            onChange={(val) => {
              setDateRange(val);
              setPage(1);
            }}
          />
          <Button icon={<ReloadOutlined />} loading={isFetching} onClick={() => refetch()}>
            Refresh
          </Button>
          <Button icon={<DownloadOutlined />} onClick={handleExport}>
            Export CSV
          </Button>
        </Space>
      }
    >
      <Flex vertical gap="large">
        <Alert
          type="info"
          showIcon
          title="Tracking Accuracy Notes"
          description="SMTP acceptance records SENT only (not DELIVERED). Tracked opens rely on a 1×1 pixel and may be affected by image blocking or privacy proxies. Tracked clicks may include automated link scanners."
        />

        <Row gutter={[10, 10]}>
          {[
            { title: 'Total Recipients', value: s.totalRecipients ?? 0 },
            { title: 'Eligible', value: s.eligibleRecipients ?? 0 },
            { title: 'Queued', value: s.queued ?? 0 },
            { title: 'Sent', value: s.sent ?? 0 },
            { title: 'Delivered', value: s.delivered ?? 0 },
            { title: 'Delivery Rate', value: fmtRate(s.deliveryRate) },
            { title: 'Hard Bounces', value: s.hardBounces ?? 0 },
            { title: 'Soft Bounces', value: s.softBounces ?? 0 },
            { title: 'Complaints', value: s.complaints ?? 0 },
            { title: 'Tracked Opens', value: s.trackedOpens ?? 0 },
            { title: 'Unique Tracked Opens', value: s.uniqueTrackedOpens ?? 0 },
            { title: 'Tracked Open Rate', value: fmtRate(s.trackedOpenRate) },
            { title: 'Tracked Clicks', value: s.trackedClicks ?? 0 },
            { title: 'Unique Tracked Clicks', value: s.uniqueTrackedClicks ?? 0 },
            { title: 'Tracked Click Rate', value: fmtRate(s.trackedClickRate) },
            { title: 'Unsubscribes', value: s.unsubscribes ?? 0 },
            { title: 'Failed', value: s.failed ?? 0 },
            { title: 'Skipped', value: s.skipped ?? 0 },
          ].map((item) => (
            <Col key={item.title} xs={12} sm={8} md={6} lg={4}>
              <Card size="small">
                <Statistic
                  title={item.title}
                  value={item.value}
                  styles={{ content: { fontSize: 18 } }}
                />
              </Card>
            </Col>
          ))}
        </Row>

        <Row gutter={[16, 16]}>
          <Col xs={24} lg={15}>
            <Card size="small" title="Delivery & Tracked Engagement Trend">
              {(analytics?.trend || []).length === 0 ? (
                <Empty description="No delivery or engagement events recorded in this range." />
              ) : (
                <ResponsiveContainer width="100%" height={260}>
                  <LineChart data={analytics.trend}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="day" />
                    <YAxis allowDecimals={false} />
                    <Tooltip />
                    <Legend />
                    <Line type="monotone" dataKey="sent" stroke="#1677ff" name="Sent" />
                    <Line type="monotone" dataKey="delivered" stroke="#52c41a" name="Delivered" />
                    <Line type="monotone" dataKey="trackedOpens" stroke="#13c2c2" name="Tracked Opens" />
                    <Line type="monotone" dataKey="trackedClicks" stroke="#722ed1" name="Tracked Clicks" />
                    <Line type="monotone" dataKey="bounced" stroke="#ff4d4f" name="Bounced" />
                  </LineChart>
                </ResponsiveContainer>
              )}
            </Card>
          </Col>
          <Col xs={24} lg={9}>
            <Card size="small" title="Bounce Breakdown">
              <ResponsiveContainer width="100%" height={260}>
                <BarChart data={bounceData}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="name" />
                  <YAxis allowDecimals={false} />
                  <Tooltip />
                  <Bar dataKey="count" fill="#ff7875" name="Bounces" />
                </BarChart>
              </ResponsiveContainer>
            </Card>
          </Col>
        </Row>

        <Card size="small" title="Recipient Activity">
          <Flex vertical gap="middle">
            <Space wrap>
              <Input
                allowClear
                prefix={<SearchOutlined />}
                placeholder="Search recipient email..."
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                style={{ width: 240 }}
              />
              <Select
                value={eventFilter}
                style={{ width: 170 }}
                onChange={(v) => {
                  setEventFilter(v);
                  setPage(1);
                }}
                options={[
                  { label: 'All Events', value: 'ALL' },
                  { label: 'Sent', value: 'SENT' },
                  { label: 'Delivered', value: 'DELIVERED' },
                  { label: 'Tracked Open', value: 'OPENED' },
                  { label: 'Tracked Click', value: 'CLICKED' },
                  { label: 'Bounced', value: 'BOUNCED' },
                  { label: 'Complained', value: 'COMPLAINED' },
                  { label: 'Unsubscribed', value: 'UNSUBSCRIBED' },
                  { label: 'Failed', value: 'FAILED' },
                ]}
              />
            </Space>

            <Table
              rowKey="id"
              size="small"
              loading={activityLoading}
              columns={activityColumns}
              dataSource={activity?.items || []}
              pagination={{
                current: activity?.pagination?.page || page,
                pageSize: activity?.pagination?.limit || 15,
                total: activity?.pagination?.total || 0,
                onChange: setPage,
              }}
              locale={{ emptyText: <Empty description="No recipient activity recorded yet." /> }}
            />
          </Flex>
        </Card>
      </Flex>
    </Card>
  );
}
