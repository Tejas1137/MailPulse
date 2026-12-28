'use client';

import Link from 'next/link';
import {
  Button,
  Card,
  Col,
  Empty,
  Flex,
  Row,
  Space,
  Statistic,
  Typography,
} from 'antd';
import {
  ArrowRightOutlined,
  BarChartOutlined,
  CheckCircleOutlined,
  ContactsOutlined,
  FileTextOutlined,
  MailOutlined,
  PlusOutlined,
  SendOutlined,
  SettingOutlined,
  TeamOutlined,
  UploadOutlined,
} from '@ant-design/icons';
import PageHeader from '@/components/layout/PageHeader';
import { ROUTES } from '@/constants/routes';

const KPI_ITEMS = [
  {
    key: 'totalContacts',
    title: 'Total Contacts',
    value: '--',
    icon: <ContactsOutlined />,
    hint: 'Connect contacts to track growth',
  },
  {
    key: 'campaignsSent',
    title: 'Campaigns Sent',
    value: '--',
    icon: <SendOutlined />,
    hint: 'No campaigns sent yet',
  },
  {
    key: 'emailsDelivered',
    title: 'Emails Delivered',
    value: '--',
    icon: <CheckCircleOutlined />,
    hint: 'Delivery metrics appear after sending',
  },
  {
    key: 'averageOpenRate',
    title: 'Average Open Rate',
    value: '--',
    icon: <BarChartOutlined />,
    hint: 'Engagement metrics appear after sending',
  },
];

const GETTING_STARTED_ITEMS = [
  {
    key: 'import-contacts',
    title: 'Import Contacts',
    description: 'Build and organize your subscriber list to reach the right audience.',
    cta: 'Go to Contacts',
    href: ROUTES.CONTACTS,
    icon: <UploadOutlined />,
  },
  {
    key: 'create-template',
    title: 'Create Email Template',
    description: 'Prepare reusable, responsive layouts for your upcoming campaigns.',
    cta: 'Open Templates',
    href: ROUTES.TEMPLATES,
    icon: <FileTextOutlined />,
  },
  {
    key: 'create-campaign',
    title: 'Create Campaign',
    description: 'Draft and schedule your first email campaign for your subscribers.',
    cta: 'Go to Campaigns',
    href: ROUTES.CAMPAIGNS,
    icon: <MailOutlined />,
  },
  {
    key: 'configure-domain',
    title: 'Configure Sending Domain',
    description: 'Set up workspace preferences and sender settings for reliable delivery.',
    cta: 'Open Settings',
    href: ROUTES.SETTINGS,
    icon: <SettingOutlined />,
  },
];

export default function DashboardOverview() {
  return (
    <Flex vertical gap="large">
      <PageHeader
        title="Welcome back"
        subtitle="Manage your email campaigns and grow your audience."
        extra={
          <Link href={ROUTES.CAMPAIGNS}>
            <Button type="primary" icon={<PlusOutlined />}>
              Create Campaign
            </Button>
          </Link>
        }
      />

      <Row gutter={[16, 16]}>
        {KPI_ITEMS.map((item) => (
          <Col key={item.key} xs={24} sm={12} xl={6}>
            <Card>
              <Flex vertical gap="small">
                <Statistic
                  title={
                    <Space size="small">
                      {item.icon}
                      <span>{item.title}</span>
                    </Space>
                  }
                  value={item.value}
                />
                <Typography.Text type="secondary">{item.hint}</Typography.Text>
              </Flex>
            </Card>
          </Col>
        ))}
      </Row>

      <Row gutter={[16, 16]}>
        <Col xs={24} lg={14}>
          <Card
            title={
              <Space size="small">
                <MailOutlined />
                <span>Campaign Activity</span>
              </Space>
            }
            extra={<Link href={ROUTES.CAMPAIGNS}>View all</Link>}
          >
            <Empty
              description={
                <Space orientation="vertical" size="small">
                  <Typography.Text strong>No campaign activity yet</Typography.Text>
                  <Typography.Text type="secondary">
                    Once you create and send campaigns, recent performance and status updates will
                    appear here.
                  </Typography.Text>
                </Space>
              }
            >
              <Link href={ROUTES.CAMPAIGNS}>
                <Button type="primary" icon={<PlusOutlined />}>
                  Create your first campaign
                </Button>
              </Link>
            </Empty>
          </Card>
        </Col>

        <Col xs={24} lg={10}>
          <Card
            title={
              <Space size="small">
                <TeamOutlined />
                <span>Audience Overview</span>
              </Space>
            }
            extra={<Link href={ROUTES.AUDIENCE}>Manage audience</Link>}
          >
            <Empty
              description={
                <Space orientation="vertical" size="small">
                  <Typography.Text strong>No audience data yet</Typography.Text>
                  <Typography.Text type="secondary">
                    Import subscribers or organize segments to view audience insights here.
                  </Typography.Text>
                </Space>
              }
            >
              <Link href={ROUTES.CONTACTS}>
                <Button icon={<ContactsOutlined />}>Manage Contacts</Button>
              </Link>
            </Empty>
          </Card>
        </Col>
      </Row>

      <Card title="Getting Started">
        <Row gutter={[16, 16]}>
          {GETTING_STARTED_ITEMS.map((step) => (
            <Col key={step.key} xs={24} sm={12} xl={6}>
              <Card
                type="inner"
                title={
                  <Space size="small">
                    {step.icon}
                    <span>{step.title}</span>
                  </Space>
                }
              >
                <Flex vertical gap="middle">
                  <Typography.Text type="secondary">{step.description}</Typography.Text>
                  <Link href={step.href}>
                    <Button block icon={<ArrowRightOutlined />} iconPlacement="end">
                      {step.cta}
                    </Button>
                  </Link>
                </Flex>
              </Card>
            </Col>
          ))}
        </Row>
      </Card>
    </Flex>
  );
}
