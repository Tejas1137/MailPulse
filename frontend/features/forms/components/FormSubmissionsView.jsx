'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Alert,
  Button,
  Card,
  Col,
  Descriptions,
  Divider,
  Drawer,
  Empty,
  Input,
  Row,
  Select,
  Space,
  Statistic,
  Table,
  Tag,
  Typography,
  message,
} from 'antd';
import {
  ArrowLeftOutlined,
  DownloadOutlined,
  EyeOutlined,
  ReloadOutlined,
  SearchOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import { ROUTES } from '@/constants/routes';
import { exportFormSubmissionsCsv } from '@/services/api/formService';
import {
  useFormDetail,
  useFormSubmissions,
  useFormSubmissionsSummary,
} from '@/hooks/useForms';
import { FormStatusTag, SubmissionStatusTag } from './FormStatusTag';

const { Title, Text } = Typography;

export default function FormSubmissionsView({ formId }) {
  const router = useRouter();
  const [filters, setFilters] = useState({ page: 1, limit: 15, search: '', status: undefined });
  const [selected, setSelected] = useState(null);
  const [exporting, setExporting] = useState(false);

  const formQuery = useFormDetail(formId);
  const summaryQuery = useFormSubmissionsSummary(formId);
  const listQuery = useFormSubmissions(formId, {
    page: filters.page,
    limit: filters.limit,
    ...(filters.search ? { search: filters.search } : {}),
    ...(filters.status ? { status: filters.status } : {}),
  });

  const summary = summaryQuery.data || {};

  const handleExport = async () => {
    setExporting(true);
    try {
      await exportFormSubmissionsCsv(formId, filters.status ? { status: filters.status } : {});
      message.success('CSV export downloaded (formula-injection protected).');
    } catch (err) {
      message.error(err?.response?.data?.message || err?.message || 'Could not export CSV.');
    } finally {
      setExporting(false);
    }
  };

  const columns = [
    {
      title: 'Email',
      dataIndex: 'emailNormalized',
      key: 'emailNormalized',
      render: (e) => <Text strong>{e}</Text>,
    },
    {
      title: 'Status',
      dataIndex: 'status',
      key: 'status',
      width: 170,
      render: (st) => <SubmissionStatusTag status={st} />,
    },
    {
      title: 'Verification',
      dataIndex: 'verificationStatus',
      key: 'verificationStatus',
      width: 140,
      render: (v) =>
        v ? <Tag color={v === 'VALID' ? 'success' : v === 'CATCH_ALL' ? 'gold' : 'default'}>{v}</Tag> : '—',
    },
    {
      title: 'Consent',
      dataIndex: 'consentGranted',
      key: 'consentGranted',
      width: 110,
      render: (ok) => <Tag color={ok ? 'success' : 'default'}>{ok ? 'GRANTED' : 'NO'}</Tag>,
    },
    {
      title: 'Opt-In',
      dataIndex: 'optInStatus',
      key: 'optInStatus',
      width: 120,
      render: (st) =>
        st ? (
          <Tag color={st === 'CONFIRMED' ? 'success' : st === 'PENDING' ? 'gold' : 'default'}>
            {st}
          </Tag>
        ) : (
          '—'
        ),
    },
    {
      title: 'List Added',
      dataIndex: 'listAdded',
      key: 'listAdded',
      width: 100,
      align: 'center',
      render: (ok) => (ok ? <Tag color="blue">Yes</Tag> : 'No'),
    },
    {
      title: 'Submitted',
      dataIndex: 'submittedAt',
      key: 'submittedAt',
      width: 155,
      render: (dt) => dayjs(dt).format('YYYY-MM-DD HH:mm'),
    },
    {
      title: 'Action',
      key: 'action',
      width: 100,
      render: (_, r) => (
        <Button size="small" icon={<EyeOutlined />} onClick={() => setSelected(r)}>
          Details
        </Button>
      ),
    },
  ];

  return (
    <Space orientation="vertical" size={20} style={{ width: '100%' }}>
      <Row justify="space-between" align="middle" gutter={[12, 12]}>
        <Col>
          <Space align="center">
            <Button icon={<ArrowLeftOutlined />} onClick={() => router.push(ROUTES.FORMS)}>
              Back
            </Button>
            <Title level={3} style={{ margin: 0 }}>
              {formQuery.data?.name || 'Form'} — Submissions
            </Title>
            {formQuery.data?.status ? <FormStatusTag status={formQuery.data.status} /> : null}
          </Space>
        </Col>
        <Col>
          <Space>
            <Button
              icon={<ReloadOutlined />}
              onClick={() => {
                summaryQuery.refetch();
                listQuery.refetch();
              }}
            >
              Refresh
            </Button>
            <Button
              type="primary"
              icon={<DownloadOutlined />}
              loading={exporting}
              onClick={handleExport}
            >
              Export CSV
            </Button>
          </Space>
        </Col>
      </Row>

      <Row gutter={[16, 16]}>
        <Col xs={12} md={4}>
          <Card size="small">
            <Statistic title="Total" value={summary.totalSubmissions || 0} />
          </Card>
        </Col>
        <Col xs={12} md={4}>
          <Card size="small">
            <Statistic
              title="Accepted"
              value={summary.accepted || 0}
              styles={{ content: { color: '#16A34A' } }}
            />
          </Card>
        </Col>
        <Col xs={12} md={4}>
          <Card size="small">
            <Statistic
              title="Pending Verif."
              value={summary.pendingVerification || 0}
              styles={{ content: { color: '#4F46E5' } }}
            />
          </Card>
        </Col>
        <Col xs={12} md={4}>
          <Card size="small">
            <Statistic
              title="Rejected"
              value={summary.rejected || 0}
              styles={{ content: { color: '#DC2626' } }}
            />
          </Card>
        </Col>
        <Col xs={12} md={4}>
          <Card size="small">
            <Statistic title="Contacts Created" value={summary.contactsCreated || 0} />
          </Card>
        </Col>
        <Col xs={12} md={4}>
          <Card size="small">
            <Statistic title="Added to List" value={summary.listAdded || 0} />
          </Card>
        </Col>
      </Row>

      <Card>
        <Space orientation="vertical" size={16} style={{ width: '100%' }}>
          <Row gutter={[12, 12]}>
            <Col xs={24} md={12}>
              <Input
                allowClear
                prefix={<SearchOutlined />}
                placeholder="Search email address..."
                value={filters.search}
                onChange={(e) => setFilters((prev) => ({ ...prev, search: e.target.value, page: 1 }))}
              />
            </Col>
            <Col xs={24} md={6}>
              <Select
                allowClear
                style={{ width: '100%' }}
                placeholder="Filter by status"
                value={filters.status}
                onChange={(val) => setFilters((prev) => ({ ...prev, status: val, page: 1 }))}
                options={[
                  { value: 'ACCEPTED', label: 'Accepted' },
                  { value: 'PENDING_VERIFICATION', label: 'Pending Verification' },
                  { value: 'REJECTED', label: 'Rejected' },
                  { value: 'SUPPRESSED', label: 'Suppressed' },
                  { value: 'SPAM_BLOCKED', label: 'Spam Blocked' },
                ]}
              />
            </Col>
          </Row>

          <Table
            rowKey="id"
            loading={listQuery.isLoading}
            columns={columns}
            dataSource={listQuery.data?.items || []}
            scroll={{ x: 880 }}
            locale={{ emptyText: <Empty description="No submissions recorded yet." /> }}
            pagination={{
              current: listQuery.data?.pagination?.page || 1,
              pageSize: listQuery.data?.pagination?.limit || 15,
              total: listQuery.data?.pagination?.total || 0,
              showSizeChanger: false,
              onChange: (page) => setFilters((prev) => ({ ...prev, page })),
            }}
          />
        </Space>
      </Card>

      <Drawer
        title="Submission Details"
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        size={560}
      >
        {selected ? (
          <Space orientation="vertical" size={16} style={{ width: '100%' }}>
            {selected.verificationWarning ? (
              <Alert
                type="warning"
                showIcon
                title="Catch-All Risk Warning"
                description={selected.verificationWarning}
              />
            ) : null}
            {selected.errorMessage ? (
              <Alert
                type="error"
                showIcon
                title={selected.errorCode || 'Processing Note'}
                description={selected.errorMessage}
              />
            ) : null}
            <Descriptions bordered size="small" column={2}>
              <Descriptions.Item label="Email" span={2}>
                <Text strong>{selected.emailNormalized}</Text>
              </Descriptions.Item>
              <Descriptions.Item label="Status">
                <SubmissionStatusTag status={selected.status} />
              </Descriptions.Item>
              <Descriptions.Item label="List Added">
                {selected.listAdded ? 'Yes' : 'No'}
              </Descriptions.Item>
              <Descriptions.Item label="Verification">
                {selected.verificationStatus || 'Unverified'}
              </Descriptions.Item>
              <Descriptions.Item label="Consent Granted">
                {selected.consentGranted ? 'YES' : 'NO'}
              </Descriptions.Item>
              <Descriptions.Item label="Double Opt-In Status">
                {selected.optInStatus || 'Not Required'}
              </Descriptions.Item>
              <Descriptions.Item label="Opt-In Confirmed At">
                {selected.optInConfirmedAt
                  ? dayjs(selected.optInConfirmedAt).format('YYYY-MM-DD HH:mm:ss')
                  : '—'}
              </Descriptions.Item>
              <Descriptions.Item label="Contact Created">
                {selected.contactCreated ? 'New Contact' : 'Existing Contact'}
              </Descriptions.Item>
              <Descriptions.Item label="Submitted At">
                {dayjs(selected.submittedAt).format('YYYY-MM-DD HH:mm:ss')}
              </Descriptions.Item>
            </Descriptions>

            {selected.processingNotes ? (
              <Alert type="info" showIcon title="Processing Note" description={selected.processingNotes} />
            ) : null}

            <Divider titlePlacement="left">Submitted Fields</Divider>
            <Descriptions bordered size="small" column={1}>
              {Object.entries(selected.submittedData || {}).map(([k, v]) => (
                <Descriptions.Item key={k} label={k}>
                  {String(v ?? '')}
                </Descriptions.Item>
              ))}
            </Descriptions>

            <Divider titlePlacement="left">Consent Evidence</Divider>
            <Descriptions bordered size="small" column={1}>
              <Descriptions.Item label="Accepted">
                {selected.consentEvidence?.accepted ? 'Yes (explicit affirmative)' : 'No'}
              </Descriptions.Item>
              <Descriptions.Item label="Version">
                {selected.consentEvidence?.version || '—'}
              </Descriptions.Item>
              <Descriptions.Item label="Statement">
                {selected.consentEvidence?.checkboxText || '—'}
              </Descriptions.Item>
              <Descriptions.Item label="Recorded At">
                {selected.consentEvidence?.recordedAt || '—'}
              </Descriptions.Item>
            </Descriptions>
          </Space>
        ) : null}
      </Drawer>
    </Space>
  );
}
