'use client';

import Link from 'next/link';
import {
  Alert,
  Button,
  Card,
  Col,
  Flex,
  Row,
  Skeleton,
  Space,
  Statistic,
  Typography,
} from 'antd';
import {
  ArrowRightOutlined,
  CheckCircleOutlined,
  ClockCircleOutlined,
  ContactsOutlined,
  FilterOutlined,
  ProfileOutlined,
  ReloadOutlined,
  StopOutlined,
  TagsOutlined,
  UnorderedListOutlined,
  UserDeleteOutlined,
} from '@ant-design/icons';
import PageHeader from '@/components/layout/PageHeader';
import { ROUTES } from '@/constants/routes';
import { useAudienceOverviewStats } from '@/hooks/useAudience';
import { useAuthStore } from '@/store/useAuthStore';
import { getUserFriendlyErrorMessage } from '@/utils/handleApiError';
import { extractAudiencePermissions } from '../constants/audienceConstants';

const QUICK_LINKS = [
  {
    key: 'contacts',
    title: 'Contacts',
    description: 'Search, filter, create, edit, and manage subscriber profiles and consent.',
    href: ROUTES.CONTACTS,
    cta: 'Manage Contacts',
    icon: <ContactsOutlined />,
  },
  {
    key: 'lists',
    title: 'Contact Lists',
    description: 'Group subscribers into targeted lists and organize campaign audiences.',
    href: ROUTES.AUDIENCE_LISTS,
    cta: 'Manage Lists',
    icon: <UnorderedListOutlined />,
  },
  {
    key: 'segments',
    title: 'Segments',
    description: 'Build dynamic AND/OR rules with live campaign-eligibility counts.',
    href: ROUTES.AUDIENCE_SEGMENTS,
    cta: 'Manage Segments',
    icon: <FilterOutlined />,
  },
  {
    key: 'tags',
    title: 'Tags',
    description: 'Label contacts with color-coded tags for quick filtering and personalization.',
    href: ROUTES.AUDIENCE_TAGS,
    cta: 'Manage Tags',
    icon: <TagsOutlined />,
  },
  {
    key: 'custom-fields',
    title: 'Custom Fields',
    description: 'Define structured text, number, date, boolean, and dropdown attributes.',
    href: ROUTES.AUDIENCE_CUSTOM_FIELDS,
    cta: 'Manage Fields',
    icon: <ProfileOutlined />,
  },
];

export default function AudienceOverview() {
  const membership = useAuthStore((state) => state.membership);
  const perms = extractAudiencePermissions(membership);

  const { data, isLoading, isFetching, isError, error, refetch } = useAudienceOverviewStats({
    enabled: perms.canReadContacts,
  });

  const statCards = [
    {
      key: 'totalContacts',
      title: 'Total Contacts',
      value: data?.totalContacts,
      icon: <ContactsOutlined />,
      hint: 'Active contacts in workspace',
    },
    {
      key: 'subscribedContacts',
      title: 'Subscribed Contacts',
      value: data?.subscribedContacts,
      icon: <CheckCircleOutlined />,
      hint: 'Status set to Subscribed',
    },
    {
      key: 'pendingContacts',
      title: 'Pending Contacts',
      value: data?.pendingContacts,
      icon: <ClockCircleOutlined />,
      hint: 'Awaiting confirmation or consent',
    },
    {
      key: 'unsubscribedContacts',
      title: 'Unsubscribed',
      value: data?.unsubscribedContacts,
      icon: <UserDeleteOutlined />,
      hint: 'Status set to Unsubscribed',
    },
    {
      key: 'withdrawnConsentContacts',
      title: 'Withdrawn Consent',
      value: data?.withdrawnConsentContacts,
      icon: <StopOutlined />,
      hint: 'Consent status is Withdrawn',
    },
    {
      key: 'totalLists',
      title: 'Total Contact Lists',
      value: data?.totalLists,
      icon: <UnorderedListOutlined />,
      hint: 'Active audience lists',
    },
    {
      key: 'totalTags',
      title: 'Total Tags',
      value: data?.totalTags,
      icon: <TagsOutlined />,
      hint: 'Available contact labels',
    },
    {
      key: 'totalCustomFields',
      title: 'Custom Fields',
      value: data?.totalCustomFields,
      icon: <ProfileOutlined />,
      hint: 'Structured contact attributes',
    },
  ];

  return (
    <Flex vertical gap="large">
      <PageHeader
        title="Audience Overview"
        subtitle="Monitor subscriber growth, consent readiness, lists, tags, and custom attributes."
        extra={
          <Space>
            <Button
              icon={<ReloadOutlined />}
              loading={isFetching && !isLoading}
              onClick={() => refetch()}
            >
              Refresh
            </Button>
            <Link href={ROUTES.CONTACTS}>
              <Button type="primary" icon={<ContactsOutlined />}>
                View Contacts
              </Button>
            </Link>
          </Space>
        }
      />

      {!perms.canReadContacts ? (
        <Alert
          type="warning"
          showIcon
          title="Insufficient permissions"
          description="Your role does not have permission to view audience data."
        />
      ) : isError ? (
        <Alert
          type="error"
          showIcon
          title="Could not load audience statistics"
          description={getUserFriendlyErrorMessage(
            error,
            'Live audience counts are temporarily unavailable.',
          )}
          action={
            <Button size="small" danger onClick={() => refetch()}>
              Retry
            </Button>
          }
        />
      ) : (
        <Row gutter={[16, 16]}>
          {statCards.map((item) => (
            <Col key={item.key} xs={24} sm={12} xl={6}>
              <Card>
                {isLoading ? (
                  <Skeleton active paragraph={{ rows: 1 }} />
                ) : (
                  <Flex vertical gap={4}>
                    <Statistic
                      title={
                        <Space size="small">
                          {item.icon}
                          <span>{item.title}</span>
                        </Space>
                      }
                      value={typeof item.value === 'number' ? item.value : '—'}
                    />
                    <Typography.Text type="secondary">{item.hint}</Typography.Text>
                  </Flex>
                )}
              </Card>
            </Col>
          ))}
        </Row>
      )}

      <Card title="Audience Workspace">
        <Row gutter={[16, 16]}>
          {QUICK_LINKS.map((item) => (
            <Col key={item.key} xs={24} sm={12} xl={6}>
              <Card
                type="inner"
                title={
                  <Space size="small">
                    {item.icon}
                    <span>{item.title}</span>
                  </Space>
                }
              >
                <Flex vertical gap="middle">
                  <Typography.Text type="secondary">{item.description}</Typography.Text>
                  <Link href={item.href}>
                    <Button block icon={<ArrowRightOutlined />} iconPlacement="end">
                      {item.cta}
                    </Button>
                  </Link>
                </Flex>
              </Card>
            </Col>
          ))}
        </Row>
      </Card>

      <Alert
        type="info"
        showIcon
        title="Note on Unsubscribed & Withdrawn Consent Counts"
        description="Unsubscribed (contact status) and Withdrawn Consent (consent status) are reported separately because a contact can hold both states simultaneously."
      />
    </Flex>
  );
}
