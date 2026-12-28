'use client';

import { useEffect, useState } from 'react';
import {
  Alert,
  Card,
  Col,
  Drawer,
  Empty,
  Flex,
  Input,
  Row,
  Space,
  Statistic,
  Switch,
  Table,
  Tag,
  Typography,
} from 'antd';
import { SearchOutlined } from '@ant-design/icons';
import { useSegmentContacts } from '@/hooks/useSegments';
import { ConsentStatusTag, ContactStatusTag } from './AudienceStatusTag';

const VERIFICATION_TAG_COLORS = {
  VALID: 'success',
  CATCH_ALL: 'warning',
  INVALID: 'error',
  UNKNOWN: 'default',
  SPAMTRAP: 'volcano',
  ABUSE: 'magenta',
  DO_NOT_MAIL: 'red',
};

export default function SegmentContactsDrawer({ segment, open, onClose }) {
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [eligibleOnly, setEligibleOnly] = useState(false);
  const [page, setPage] = useState(1);

  useEffect(() => {
    if (!open) {
      setSearchInput('');
      setDebouncedSearch('');
      setEligibleOnly(false);
      setPage(1);
    }
  }, [open, segment?.id]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const { data, isLoading } = useSegmentContacts(
    segment?.id,
    {
      page,
      limit: 15,
      search: debouncedSearch,
      eligibleOnly,
      includeCatchAll: true,
    },
    { enabled: open && Boolean(segment?.id) },
  );

  const counts = data?.counts || {
    totalCount: segment?.cachedCount ?? 0,
    eligibleCount: segment?.cachedEligibleCount ?? 0,
    eligibleCatchAllCount: segment?.cachedCatchAllCount ?? 0,
    excludedCount: Math.max(
      0,
      (segment?.cachedCount ?? 0) - (segment?.cachedEligibleCount ?? 0),
    ),
  };

  const columns = [
    {
      title: 'Email',
      dataIndex: 'email',
      key: 'email',
      ellipsis: true,
    },
    {
      title: 'Name',
      key: 'name',
      render: (_, r) => [r.firstName, r.lastName].filter(Boolean).join(' ') || '—',
    },
    {
      title: 'Company',
      dataIndex: 'company',
      key: 'company',
      ellipsis: true,
      render: (v) => v || '—',
    },
    {
      title: 'Status',
      dataIndex: 'status',
      key: 'status',
      width: 120,
      render: (v) => <ContactStatusTag status={v} />,
    },
    {
      title: 'Consent',
      dataIndex: 'consentStatus',
      key: 'consentStatus',
      width: 110,
      render: (v) => <ConsentStatusTag status={v} />,
    },
    {
      title: 'Verification',
      dataIndex: 'verificationStatus',
      key: 'verificationStatus',
      width: 130,
      render: (v) =>
        v ? (
          <Tag color={VERIFICATION_TAG_COLORS[v] || 'default'}>{v}</Tag>
        ) : (
          <Tag>UNVERIFIED</Tag>
        ),
    },
  ];

  return (
    <Drawer
      open={open}
      title={segment ? `Matching Contacts — ${segment.name}` : 'Matching Contacts'}
      size={920}
      onClose={onClose}
      destroyOnHidden
    >
      <Flex vertical gap="middle">
        <Row gutter={[12, 12]}>
          <Col xs={12} md={6}>
            <Card size="small">
              <Statistic title="Total Matching" value={counts.totalCount} />
            </Card>
          </Col>
          <Col xs={12} md={6}>
            <Card size="small">
              <Statistic
                title="Campaign Eligible"
                value={counts.eligibleCount}
                styles={{ content: { color: '#389e0d' } }}
              />
            </Card>
          </Col>
          <Col xs={12} md={6}>
            <Card size="small">
              <Statistic
                title="Catch-All (Risk)"
                value={counts.eligibleCatchAllCount}
                styles={{ content: { color: '#d48806' } }}
              />
            </Card>
          </Col>
          <Col xs={12} md={6}>
            <Card size="small">
              <Statistic
                title="Excluded"
                value={counts.excludedCount}
                styles={{ content: { color: '#cf1322' } }}
              />
            </Card>
          </Col>
        </Row>

        {counts.eligibleCatchAllCount > 0 ? (
          <Alert
            type="warning"
            showIcon
            title={`${counts.eligibleCatchAllCount} catch-all contact(s) included in eligible recipients`}
            description="Catch-all addresses are allowed with warning and carry higher bounce risk."
          />
        ) : null}

        <Flex justify="space-between" wrap="wrap" gap="small" align="center">
          <Input
            allowClear
            prefix={<SearchOutlined />}
            placeholder="Search email, name, or company..."
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            style={{ width: 280 }}
          />
          <Space>
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              Campaign eligible only
            </Typography.Text>
            <Switch
              size="small"
              checked={eligibleOnly}
              onChange={(checked) => {
                setEligibleOnly(checked);
                setPage(1);
              }}
            />
          </Space>
        </Flex>

        <Table
          rowKey="id"
          size="small"
          loading={isLoading}
          columns={columns}
          dataSource={data?.items || []}
          scroll={{ x: 740 }}
          pagination={{
            current: data?.pagination?.page || page,
            pageSize: data?.pagination?.limit || 15,
            total: data?.pagination?.total || 0,
            onChange: setPage,
          }}
          locale={{
            emptyText: <Empty description="No matching contacts found." />,
          }}
        />
      </Flex>
    </Drawer>
  );
}
