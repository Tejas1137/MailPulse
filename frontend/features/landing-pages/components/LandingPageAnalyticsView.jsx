'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Button,
  Card,
  Col,
  Empty,
  Row,
  Space,
  Statistic,
  Table,
  Typography,
  message,
} from 'antd';
import {
  ArrowLeftOutlined,
  DownloadOutlined,
  ReloadOutlined,
} from '@ant-design/icons';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ROUTES } from '@/constants/routes';
import { exportLandingPageAnalyticsCsv } from '@/services/api/landingPageService';
import { useLandingPageAnalytics } from '@/hooks/useLandingPages';

const { Title, Text } = Typography;

export default function LandingPageAnalyticsView({ pageId }) {
  const router = useRouter();
  const [exporting, setExporting] = useState(false);
  const analyticsQuery = useLandingPageAnalytics(pageId);
  const data = analyticsQuery.data;
  const totals = data?.totals || {};
  const trends = Array.isArray(data?.trendsByDay) ? data.trendsByDay : [];

  const handleExport = async () => {
    setExporting(true);
    try {
      await exportLandingPageAnalyticsCsv(pageId);
      message.success('Analytics CSV downloaded.');
    } catch (err) {
      message.error(err?.response?.data?.message || err?.message || 'Could not export CSV.');
    } finally {
      setExporting(false);
    }
  };

  return (
    <Space orientation="vertical" size={20} style={{ width: '100%' }}>
      <Row justify="space-between" align="middle" gutter={[12, 12]}>
        <Col>
          <Space align="center">
            <Button icon={<ArrowLeftOutlined />} onClick={() => router.push(ROUTES.LANDING_PAGES)}>Back</Button>
            <Title level={3} style={{ margin: 0 }}>
              {data?.page?.name || 'Landing Page'} — Analytics
            </Title>
          </Space>
        </Col>
        <Col>
          <Space>
            <Button icon={<ReloadOutlined />} onClick={() => analyticsQuery.refetch()}>Refresh</Button>
            <Button type="primary" icon={<DownloadOutlined />} loading={exporting} onClick={handleExport}>
              Export CSV
            </Button>
          </Space>
        </Col>
      </Row>

      <Row gutter={[16, 16]}>
        <Col xs={12} md={4}><Card size="small"><Statistic title="Page Views" value={totals.pageViews || 0} /></Card></Col>
        <Col xs={12} md={4}><Card size="small"><Statistic title="Unique Visitors" value={totals.uniqueVisitors || 0} /></Card></Col>
        <Col xs={12} md={4}><Card size="small"><Statistic title="Form Views" value={totals.formViews || 0} /></Card></Col>
        <Col xs={12} md={4}><Card size="small"><Statistic title="Submissions" value={totals.formSubmissions || 0} /></Card></Col>
        <Col xs={12} md={4}>
          <Card size="small">
            <Statistic
              title="Confirmed Opt-Ins"
              value={totals.optInConfirmations || 0}
              styles={{ content: { color: '#16A34A' } }}
            />
          </Card>
        </Col>
        <Col xs={12} md={4}>
          <Card size="small">
            <Statistic title="Conversion Rate" value={totals.conversionRate || 0} suffix="%" />
          </Card>
        </Col>
      </Row>

      <Card title="Daily Conversion Trend">
        {trends.length === 0 ? (
          <Empty description="No analytics recorded yet." />
        ) : (
          <div style={{ width: '100%', height: 320 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={trends}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="date" />
                <YAxis allowDecimals={false} />
                <Tooltip />
                <Legend />
                <Bar dataKey="pageViews" name="Page Views" fill="#4F46E5" />
                <Bar dataKey="formSubmissions" name="Submissions" fill="#0EA5E9" />
                <Bar dataKey="optInConfirmations" name="Confirmed Opt-Ins" fill="#16A34A" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
        <Text type="secondary" style={{ fontSize: 12 }}>
          Submissions and confirmed double opt-ins are tracked separately. Privacy-safe visitor hashes are used; raw IP addresses are never stored.
        </Text>
      </Card>

      <Card title="Daily Breakdown">
        <Table
          rowKey="date"
          dataSource={trends}
          pagination={false}
          columns={[
            { title: 'Date (UTC)', dataIndex: 'date', key: 'date' },
            { title: 'Page Views', dataIndex: 'pageViews', key: 'pageViews' },
            { title: 'Form Views', dataIndex: 'formViews', key: 'formViews' },
            { title: 'Submissions', dataIndex: 'formSubmissions', key: 'formSubmissions' },
            { title: 'Confirmed Opt-Ins', dataIndex: 'optInConfirmations', key: 'optInConfirmations' },
          ]}
        />
      </Card>
    </Space>
  );
}
