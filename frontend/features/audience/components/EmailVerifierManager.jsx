'use client';

import { useEffect, useState } from 'react';
import {
  Alert,
  App,
  Button,
  Card,
  Col,
  Descriptions,
  Drawer,
  Empty,
  Flex,
  Form,
  Input,
  Modal,
  Progress,
  Row,
  Select,
  Space,
  Statistic,
  Table,
  Tabs,
  Tag,
  Typography,
  Upload,
} from 'antd';
import {
  CheckCircleOutlined,
  DeleteOutlined,
  DownloadOutlined,
  EyeOutlined,
  FileExcelOutlined,
  InboxOutlined,
  PlusOutlined,
  ReloadOutlined,
  SafetyCertificateOutlined,
  SearchOutlined,
} from '@ant-design/icons';
import PageHeader from '@/components/layout/PageHeader';
import {
  useCheckSingleEmail,
  useCreateVerificationBatch,
  useCreateVerificationBatchFromFile,
  usePreviewVerificationBatchFile,
  useVerificationBatches,
  useVerificationResultDetail,
  useVerificationResults,
  useVerifierStats,
  useVerifierStatus,
} from '@/hooks/useEmailVerifier';
import { downloadVerificationResultsCsv } from '@/services/api/emailVerifierService';
import { useAuthStore } from '@/store/useAuthStore';
import { formatDateTime } from '@/utils/formatDate';
import { getUserFriendlyErrorMessage } from '@/utils/handleApiError';
import { extractAudiencePermissions } from '../constants/audienceConstants';

const STATUS_META = {
  VALID: { label: 'Valid', color: 'success' },
  CATCH_ALL: { label: 'Catch-All (Risk)', color: 'warning' },
  INVALID: { label: 'Invalid', color: 'error' },
  UNKNOWN: { label: 'Unknown (Held)', color: 'default' },
  SPAMTRAP: { label: 'Spamtrap', color: 'volcano' },
  ABUSE: { label: 'Abuse', color: 'magenta' },
  DO_NOT_MAIL: { label: 'Do Not Mail', color: 'red' },
};

const BATCH_STATUS_META = {
  QUEUED: { label: 'Queued', color: 'processing' },
  PROCESSING: { label: 'Processing', color: 'blue' },
  COMPLETED: { label: 'Completed', color: 'success' },
  COMPLETED_WITH_ERRORS: { label: 'Completed w/ Errors', color: 'warning' },
  FAILED: { label: 'Failed', color: 'error' },
};

function VerificationStatusTag({ status }) {
  const meta = STATUS_META[status] || { label: status || 'Unverified', color: 'default' };
  return <Tag color={meta.color}>{meta.label}</Tag>;
}

function ResultDetailDrawer({ verificationId, onClose }) {
  const { data, isLoading } = useVerificationResultDetail(verificationId, {
    enabled: Boolean(verificationId),
  });

  return (
    <Drawer
      open={Boolean(verificationId)}
      title="Verification Result Details"
      size={520}
      onClose={onClose}
      destroyOnHidden
    >
      {isLoading ? (
        <Typography.Text type="secondary">Loading result...</Typography.Text>
      ) : !data ? (
        <Empty description="Result not found." />
      ) : (
        <Flex vertical gap="middle">
          <Space wrap>
            <VerificationStatusTag status={data.status} />
            {data.subStatus && data.subStatus !== 'NONE' ? (
              <Tag color="geekblue">{data.subStatus}</Tag>
            ) : null}
          </Space>

          {data.status === 'CATCH_ALL' ? (
            <Alert
              type="warning"
              showIcon
              title="Catch-All Domain Risk"
              description="Allowed onto Contact Lists with caution. Catch-all servers accept all addresses and carry higher bounce risk."
            />
          ) : null}

          {data.policy && !data.policy.allowed ? (
            <Alert
              type="error"
              showIcon
              title="Blocked from Contact Lists"
              description={data.policy.reason}
            />
          ) : null}

          <Descriptions bordered column={1} size="small">
            <Descriptions.Item label="Email">{data.email}</Descriptions.Item>
            <Descriptions.Item label="Provider">{data.provider}</Descriptions.Item>
            <Descriptions.Item label="Primary Status">{data.status}</Descriptions.Item>
            <Descriptions.Item label="Sub-Status">{data.subStatus || 'NONE'}</Descriptions.Item>
            <Descriptions.Item label="Provider Status">
              {data.providerStatus || '—'}
            </Descriptions.Item>
            <Descriptions.Item label="Provider Sub-Status">
              {data.providerSubStatus || '—'}
            </Descriptions.Item>
            <Descriptions.Item label="Verified At">
              {formatDateTime(data.verifiedAt)}
            </Descriptions.Item>
            <Descriptions.Item label="Expires At">
              {formatDateTime(data.expiresAt)}
            </Descriptions.Item>
          </Descriptions>

          {data.providerResponse ? (
            <Card size="small" title="Sanitized Provider Diagnostics">
              <pre style={{ margin: 0, fontSize: 12, whiteSpace: 'pre-wrap' }}>
                {JSON.stringify(data.providerResponse, null, 2)}
              </pre>
            </Card>
          ) : null}
        </Flex>
      )}
    </Drawer>
  );
}

export default function EmailVerifierManager() {
  const { notification } = App.useApp();
  const membership = useAuthStore((state) => state.membership);
  const perms = extractAudiencePermissions(membership);

  const [singleEmail, setSingleEmail] = useState('');
  const [singleResult, setSingleResult] = useState(null);
  const [singleError, setSingleError] = useState('');

  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkTab, setBulkTab] = useState('file');
  const [bulkForm] = Form.useForm();
  const [selectedFile, setSelectedFile] = useState(null);
  const [fileBatchLabel, setFileBatchLabel] = useState('');
  const [selectedColumn, setSelectedColumn] = useState(null);
  const [filePreview, setFilePreview] = useState(null);
  const [fileError, setFileError] = useState('');

  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [batchFilterId, setBatchFilterId] = useState(null);
  const [resultsPage, setResultsPage] = useState(1);
  const [batchesPage, setBatchesPage] = useState(1);
  const [detailId, setDetailId] = useState(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setResultsPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const { data: statusData } = useVerifierStatus({ enabled: perms.canReadContacts });
  const { data: statsData, refetch: refetchStats } = useVerifierStats({
    enabled: perms.canReadContacts,
  });
  const {
    data: resultsData,
    isLoading: resultsLoading,
    refetch: refetchResults,
  } = useVerificationResults(
    {
      page: resultsPage,
      limit: 20,
      search: debouncedSearch,
      status: statusFilter,
      batchId: batchFilterId || undefined,
    },
    { enabled: perms.canReadContacts },
  );
  const {
    data: batchesData,
    isLoading: batchesLoading,
    refetch: refetchBatches,
  } = useVerificationBatches(
    { page: batchesPage, limit: 15 },
    { enabled: perms.canReadContacts },
  );

  const checkMutation = useCheckSingleEmail();
  const batchMutation = useCreateVerificationBatch();
  const previewFileMutation = usePreviewVerificationBatchFile();
  const uploadBatchMutation = useCreateVerificationBatchFromFile();

  const isConfigured = Boolean(statusData?.configured);

  const resetBulkState = () => {
    setBulkTab('file');
    setSelectedFile(null);
    setFileBatchLabel('');
    setSelectedColumn(null);
    setFilePreview(null);
    setFileError('');
    bulkForm.resetFields();
  };

  const handleCloseBulkModal = () => {
    setBulkOpen(false);
    resetBulkState();
  };

  const handleFileSelect = async (file) => {
    setFileError('');
    setFilePreview(null);
    setSelectedColumn(null);

    const ext = `.${String(file?.name || '').split('.').pop() || ''}`.toLowerCase();
    if (!['.xlsx', '.csv', '.tsv', '.txt'].includes(ext)) {
      setFileError('Unsupported file format. Please upload a .xlsx, .csv, .tsv, or .txt file.');
      return Upload.LIST_IGNORE;
    }
    if (file.size > 10 * 1024 * 1024) {
      setFileError('File exceeds the 10 MB maximum size limit.');
      return Upload.LIST_IGNORE;
    }

    setSelectedFile(file);
    setFileBatchLabel(file.name);

    try {
      const preview = await previewFileMutation.mutateAsync({ file });
      setFilePreview(preview);
      setSelectedColumn(preview?.selectedColumn || preview?.suggestedColumn || null);
      if ((preview?.queuedEmailsCount || 0) === 0) {
        setFileError('No valid email addresses were detected in the selected column.');
      }
    } catch (err) {
      setFileError(
        getUserFriendlyErrorMessage(err, 'Could not read the uploaded file.'),
      );
    }
    return false;
  };

  const handleColumnChange = async (column) => {
    setSelectedColumn(column);
    if (!selectedFile) return;
    setFileError('');
    try {
      const preview = await previewFileMutation.mutateAsync({
        file: selectedFile,
        emailColumn: column,
      });
      setFilePreview(preview);
      if ((preview?.queuedEmailsCount || 0) === 0) {
        setFileError(`No valid email addresses found in column "${column}".`);
      }
    } catch (err) {
      setFileError(
        getUserFriendlyErrorMessage(err, 'Could not preview the selected column.'),
      );
    }
  };

  const handleUploadBatchSubmit = async () => {
    if (!selectedFile) {
      setFileError('Select a .xlsx, .csv, .tsv, or .txt file first.');
      return;
    }
    if (!filePreview || (filePreview.queuedEmailsCount || 0) === 0) {
      setFileError('No valid email addresses were found to verify.');
      return;
    }
    setFileError('');
    try {
      const result = await uploadBatchMutation.mutateAsync({
        file: selectedFile,
        emailColumn: selectedColumn || undefined,
        filename: fileBatchLabel.trim() || selectedFile.name,
      });
      const queued = result?.extractionSummary?.uniqueQueuedCount ?? result?.totalEmails ?? 0;
      const dupes = result?.extractionSummary?.duplicatesRemoved ?? 0;
      notification.success({
        title: 'Verification batch queued',
        description:
          dupes > 0
            ? `Queued ${queued} unique email(s) (${dupes} duplicate(s) removed).`
            : `Queued ${queued} unique email(s) for background verification.`,
        placement: 'topRight',
      });
      handleCloseBulkModal();
      refetchBatches();
    } catch (err) {
      setFileError(
        getUserFriendlyErrorMessage(err, 'Could not queue the uploaded file.'),
      );
    }
  };

  const handleSingleCheck = async () => {
    setSingleError('');
    setSingleResult(null);
    if (!singleEmail.trim()) {
      setSingleError('Enter an email address to verify.');
      return;
    }
    try {
      const result = await checkMutation.mutateAsync({ email: singleEmail });
      setSingleResult(result);
    } catch (err) {
      setSingleError(
        getUserFriendlyErrorMessage(err, 'Could not verify this email address.'),
      );
    }
  };

  const handleCreateBatch = async (values) => {
    const emails = String(values.emailsText || '')
      .split(/[\r\n,;]+/)
      .map((s) => s.trim())
      .filter(Boolean);

    if (emails.length === 0) {
      notification.error({
        title: 'No emails provided',
        description: 'Paste at least one email address.',
        placement: 'topRight',
      });
      return;
    }

    try {
      await batchMutation.mutateAsync({
        filename: values.filename || undefined,
        emails,
      });
      notification.success({
        title: 'Verification batch queued',
        description: `Queued ${emails.length} address(es) for background verification.`,
        placement: 'topRight',
      });
      handleCloseBulkModal();
      refetchBatches();
    } catch (err) {
      notification.error({
        title: 'Could not queue batch',
        description: getUserFriendlyErrorMessage(err),
        placement: 'topRight',
      });
    }
  };

  const handleExportCsv = async () => {
    try {
      await downloadVerificationResultsCsv({
        search: debouncedSearch,
        status: statusFilter,
        batchId: batchFilterId || undefined,
      });
    } catch (err) {
      notification.error({
        title: 'CSV export failed',
        description: getUserFriendlyErrorMessage(err),
        placement: 'topRight',
      });
    }
  };

  const resultColumns = [
    {
      title: 'Email',
      dataIndex: 'email',
      key: 'email',
      ellipsis: true,
    },
    {
      title: 'Status',
      dataIndex: 'status',
      key: 'status',
      width: 170,
      render: (status) => <VerificationStatusTag status={status} />,
    },
    {
      title: 'Sub-Status',
      dataIndex: 'subStatus',
      key: 'subStatus',
      width: 180,
      render: (s) => (s && s !== 'NONE' ? <Tag>{s}</Tag> : '—'),
    },
    {
      title: 'Provider',
      dataIndex: 'provider',
      key: 'provider',
      width: 120,
    },
    {
      title: 'Verified At',
      dataIndex: 'verifiedAt',
      key: 'verifiedAt',
      width: 155,
      render: (v) => (
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          {formatDateTime(v, 'YYYY-MM-DD HH:mm')}
        </Typography.Text>
      ),
    },
    {
      title: 'Action',
      key: 'action',
      width: 80,
      render: (_, r) => (
        <Button
          size="small"
          type="text"
          icon={<EyeOutlined />}
          onClick={() => setDetailId(r.id)}
          aria-label="View result details"
        />
      ),
    },
  ];

  const batchColumns = [
    {
      title: 'Batch',
      dataIndex: 'filename',
      key: 'filename',
      ellipsis: true,
    },
    {
      title: 'Status',
      dataIndex: 'status',
      key: 'status',
      width: 180,
      render: (status, r) => {
        const meta = BATCH_STATUS_META[status] || { label: status, color: 'default' };
        const pct =
          r.totalEmails > 0
            ? Math.min(100, Math.round(((r.processedEmails || 0) * 100) / r.totalEmails))
            : 0;
        return (
          <Flex vertical gap={2}>
            <Tag color={meta.color}>{meta.label}</Tag>
            {status === 'QUEUED' || status === 'PROCESSING' ? (
              <Progress percent={pct} size="small" showInfo={false} />
            ) : null}
          </Flex>
        );
      },
    },
    {
      title: 'Total / Valid / Catch-All / Invalid / Unknown',
      key: 'counts',
      render: (_, r) => (
        <Typography.Text style={{ fontSize: 12 }}>
          {r.totalEmails} / {r.validCount} / {r.catchAllCount} / {r.invalidCount} / {r.unknownCount}
        </Typography.Text>
      ),
    },
    {
      title: 'Created',
      dataIndex: 'createdAt',
      key: 'createdAt',
      width: 155,
      render: (v) => formatDateTime(v, 'YYYY-MM-DD HH:mm'),
    },
    {
      title: 'Action',
      key: 'action',
      width: 110,
      render: (_, r) => (
        <Button
          size="small"
          type="link"
          onClick={() => {
            setBatchFilterId(r.id);
            setResultsPage(1);
          }}
        >
          View Results
        </Button>
      ),
    },
  ];

  return (
    <Flex vertical gap="large">
      <PageHeader
        title="Email Verifier"
        subtitle="Verify subscriber addresses before adding them to Contact Lists. Only VALID and CATCH_ALL (with warning) are permitted."
        extra={
          <Space wrap>
            <Button
              icon={<ReloadOutlined />}
              onClick={() => {
                refetchStats();
                refetchResults();
                refetchBatches();
              }}
            >
              Refresh
            </Button>
            {perms.canImportContacts ? (
              <Button
                type="primary"
                icon={<PlusOutlined />}
                disabled={!isConfigured}
                onClick={() => {
                  setBulkTab('file');
                  setBulkOpen(true);
                }}
              >
                Bulk Verify / Upload File
              </Button>
            ) : null}
          </Space>
        }
      />

      {statusData && !isConfigured ? (
        <Alert
          type="warning"
          showIcon
          title="PROVIDER_NOT_CONFIGURED — Verification provider is not configured"
          description={statusData.message}
        />
      ) : null}

      <Alert
        type="info"
        showIcon
        title="Verification ≠ Marketing Consent"
        description="Passing email verification allows an address onto Contact Lists, but NEVER automatically grants marketing consent (GDPR / India DPDP)."
      />

      <Row gutter={[12, 12]}>
        {[
          { label: 'Total Checked', val: statsData?.totalChecked ?? 0 },
          { label: 'Valid', val: statsData?.VALID ?? 0 },
          { label: 'Catch-All (Risk)', val: statsData?.CATCH_ALL ?? 0 },
          { label: 'Invalid', val: statsData?.INVALID ?? 0 },
          { label: 'Unknown (Held)', val: statsData?.UNKNOWN ?? 0 },
          { label: 'Spamtrap', val: statsData?.SPAMTRAP ?? 0 },
          { label: 'Abuse', val: statsData?.ABUSE ?? 0 },
          { label: 'Do Not Mail', val: statsData?.DO_NOT_MAIL ?? 0 },
          { label: 'Disposable', val: statsData?.disposable ?? 0 },
          { label: 'Role-Based', val: statsData?.roleBased ?? 0 },
        ].map((card) => (
          <Col key={card.label} xs={12} sm={8} lg={6} xl={4}>
            <Card size="small">
              <Statistic title={card.label} value={card.val} />
            </Card>
          </Col>
        ))}
      </Row>

      <Card title="Single Email Verification">
        <Flex vertical gap="small">
          <Flex gap="small" wrap="wrap">
            <Input
              placeholder="name@company.com"
              value={singleEmail}
              onChange={(e) => setSingleEmail(e.target.value)}
              onPressEnter={handleSingleCheck}
              style={{ maxWidth: 380, flex: 1 }}
            />
            <Button
              type="primary"
              icon={<SafetyCertificateOutlined />}
              loading={checkMutation.isPending}
              onClick={handleSingleCheck}
            >
              Verify Email
            </Button>
          </Flex>

          {singleError ? <Alert type="error" showIcon title={singleError} /> : null}

          {singleResult ? (
            <Alert
              type={
                singleResult.status === 'VALID'
                  ? 'success'
                  : singleResult.status === 'CATCH_ALL'
                    ? 'warning'
                    : 'error'
              }
              showIcon
              icon={singleResult.status === 'VALID' ? <CheckCircleOutlined /> : undefined}
              title={
                <Space wrap>
                  <span>{singleResult.email}</span>
                  <VerificationStatusTag status={singleResult.status} />
                  {singleResult.subStatus !== 'NONE' ? (
                    <Tag>{singleResult.subStatus}</Tag>
                  ) : null}
                  {singleResult.cached ? <Tag color="blue">Cached (Fresh)</Tag> : null}
                </Space>
              }
              description={
                singleResult.policy?.warning ||
                singleResult.policy?.reason ||
                'Eligible for Contact Lists.'
              }
            />
          ) : null}
        </Flex>
      </Card>

      <Card>
        <Tabs
          items={[
            {
              key: 'results',
              label: 'Verification Results',
              children: (
                <Flex vertical gap="middle">
                  <Flex justify="space-between" wrap="wrap" gap="small">
                    <Space wrap>
                      <Input
                        allowClear
                        prefix={<SearchOutlined />}
                        placeholder="Search email..."
                        value={searchInput}
                        onChange={(e) => setSearchInput(e.target.value)}
                        style={{ width: 240 }}
                      />
                      <Select
                        value={statusFilter}
                        style={{ width: 170 }}
                        onChange={(v) => {
                          setStatusFilter(v);
                          setResultsPage(1);
                        }}
                        options={[
                          { label: 'All statuses', value: 'ALL' },
                          { label: 'Valid', value: 'VALID' },
                          { label: 'Catch-All', value: 'CATCH_ALL' },
                          { label: 'Invalid', value: 'INVALID' },
                          { label: 'Unknown', value: 'UNKNOWN' },
                          { label: 'Spamtrap', value: 'SPAMTRAP' },
                          { label: 'Abuse', value: 'ABUSE' },
                          { label: 'Do Not Mail', value: 'DO_NOT_MAIL' },
                        ]}
                      />
                      {batchFilterId ? (
                        <Button onClick={() => setBatchFilterId(null)}>
                          Clear batch filter
                        </Button>
                      ) : null}
                    </Space>
                    <Button icon={<DownloadOutlined />} onClick={handleExportCsv}>
                      Export CSV
                    </Button>
                  </Flex>

                  <Table
                    rowKey="id"
                    size="small"
                    loading={resultsLoading}
                    columns={resultColumns}
                    dataSource={resultsData?.items || []}
                    scroll={{ x: 820 }}
                    pagination={{
                      current: resultsData?.pagination?.page || 1,
                      pageSize: resultsData?.pagination?.limit || 20,
                      total: resultsData?.pagination?.total || 0,
                      onChange: setResultsPage,
                    }}
                    locale={{
                      emptyText: <Empty description="No verification results yet." />,
                    }}
                  />
                </Flex>
              ),
            },
            {
              key: 'batches',
              label: 'Batch History',
              children: (
                <Table
                  rowKey="id"
                  size="small"
                  loading={batchesLoading}
                  columns={batchColumns}
                  dataSource={batchesData?.items || []}
                  scroll={{ x: 760 }}
                  pagination={{
                    current: batchesData?.pagination?.page || 1,
                    pageSize: batchesData?.pagination?.limit || 15,
                    total: batchesData?.pagination?.total || 0,
                    onChange: setBatchesPage,
                  }}
                  locale={{
                    emptyText: <Empty description="No verification batches yet." />,
                  }}
                />
              ),
            },
          ]}
        />
      </Card>

      <Modal
        open={bulkOpen}
        title="Bulk Email Verification"
        width={620}
        onCancel={handleCloseBulkModal}
        onOk={() => {
          if (bulkTab === 'file') {
            handleUploadBatchSubmit();
          } else {
            bulkForm.submit();
          }
        }}
        okText={
          bulkTab === 'file' && filePreview?.queuedEmailsCount
            ? `Queue ${filePreview.queuedEmailsCount.toLocaleString()} Email(s)`
            : 'Queue Batch'
        }
        okButtonProps={{
          disabled:
            bulkTab === 'file'
              ? !selectedFile ||
                previewFileMutation.isPending ||
                !filePreview ||
                (filePreview.queuedEmailsCount || 0) === 0
              : false,
        }}
        confirmLoading={batchMutation.isPending || uploadBatchMutation.isPending}
        destroyOnHidden
      >
        <Tabs
          activeKey={bulkTab}
          onChange={setBulkTab}
          items={[
            {
              key: 'file',
              label: (
                <Space size={6}>
                  <FileExcelOutlined />
                  <span>Upload File (Excel / CSV / TXT / TSV)</span>
                </Space>
              ),
              children: (
                <Flex vertical gap="middle">
                  <Typography.Text type="secondary" style={{ fontSize: 13 }}>
                    Upload an Excel (.xlsx), CSV (.csv), TSV (.tsv), or plain text (.txt) file.
                    Max 10 MB, up to 5,000 unique emails per batch. Duplicates and blank rows are
                    automatically removed.
                  </Typography.Text>

                  {!selectedFile ? (
                    <Upload.Dragger
                      accept=".xlsx,.csv,.tsv,.txt"
                      multiple={false}
                      showUploadList={false}
                      beforeUpload={handleFileSelect}
                    >
                      <p className="ant-upload-drag-icon">
                        <InboxOutlined />
                      </p>
                      <p className="ant-upload-text">
                        Click or drag file here to upload
                      </p>
                      <p className="ant-upload-hint">
                        Supports Excel (.xlsx), CSV (.csv), TSV (.tsv), and TXT (.txt)
                      </p>
                    </Upload.Dragger>
                  ) : (
                    <Card size="small">
                      <Flex justify="space-between" align="center" gap="small">
                        <Space>
                          <FileExcelOutlined />
                          <div>
                            <Typography.Text strong>{selectedFile.name}</Typography.Text>
                            <div>
                              <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                                {(selectedFile.size / 1024).toFixed(1)} KB
                                {filePreview?.format
                                  ? ` · ${filePreview.format.toUpperCase()}`
                                  : ''}
                              </Typography.Text>
                            </div>
                          </div>
                        </Space>
                        <Button
                          size="small"
                          danger
                          type="text"
                          icon={<DeleteOutlined />}
                          onClick={() => {
                            setSelectedFile(null);
                            setFileBatchLabel('');
                            setSelectedColumn(null);
                            setFilePreview(null);
                            setFileError('');
                          }}
                        >
                          Remove
                        </Button>
                      </Flex>
                    </Card>
                  )}

                  {previewFileMutation.isPending ? (
                    <Alert
                      type="info"
                      showIcon
                      title="Reading and analyzing uploaded file..."
                    />
                  ) : null}

                  {fileError ? <Alert type="error" showIcon title={fileError} /> : null}

                  {filePreview ? (
                    <Flex vertical gap="small">
                      <div>
                        <Typography.Text strong style={{ display: 'block', marginBottom: 4 }}>
                          Batch Label
                        </Typography.Text>
                        <Input
                          value={fileBatchLabel}
                          onChange={(e) => setFileBatchLabel(e.target.value)}
                          placeholder="e.g. leads-december.xlsx"
                          maxLength={255}
                        />
                      </div>

                      {Array.isArray(filePreview.headers) && filePreview.headers.length > 1 ? (
                        <div>
                          <Typography.Text strong style={{ display: 'block', marginBottom: 4 }}>
                            Email Column
                          </Typography.Text>
                          <Select
                            value={selectedColumn}
                            onChange={handleColumnChange}
                            style={{ width: '100%' }}
                            loading={previewFileMutation.isPending}
                            options={filePreview.headers.map((h) => ({
                              label:
                                h === filePreview.suggestedColumn
                                  ? `${h} (auto-detected)`
                                  : h,
                              value: h,
                            }))}
                          />
                        </div>
                      ) : null}

                      <Row gutter={[8, 8]}>
                        <Col span={6}>
                          <Card size="small">
                            <Statistic
                              title="Total Rows"
                              value={filePreview.totalRows || 0}
                              styles={{ content: { fontSize: 18 } }}
                            />
                          </Card>
                        </Col>
                        <Col span={6}>
                          <Card size="small">
                            <Statistic
                              title="Unique Ready"
                              value={filePreview.queuedEmailsCount || 0}
                              styles={{ content: { fontSize: 18, color: '#389e0d' } }}
                            />
                          </Card>
                        </Col>
                        <Col span={6}>
                          <Card size="small">
                            <Statistic
                              title="Duplicates"
                              value={filePreview.duplicateCount || 0}
                              styles={{ content: { fontSize: 18 } }}
                            />
                          </Card>
                        </Col>
                        <Col span={6}>
                          <Card size="small">
                            <Statistic
                              title="Invalid Syntax"
                              value={filePreview.invalidSyntaxCount || 0}
                              styles={{ content: { fontSize: 18, color: '#cf1322' } }}
                            />
                          </Card>
                        </Col>
                      </Row>

                      {filePreview.cappedAtMax ? (
                        <Alert
                          type="warning"
                          showIcon
                          title={`File contains ${filePreview.uniqueEmailsCount.toLocaleString()} unique emails.`}
                          description={`Only the first ${filePreview.maxBatchEmails.toLocaleString()} unique emails will be queued in this batch.`}
                        />
                      ) : null}
                    </Flex>
                  ) : null}
                </Flex>
              ),
            },
            {
              key: 'paste',
              label: 'Paste Emails',
              children: (
                <Form form={bulkForm} layout="vertical" onFinish={handleCreateBatch}>
                  <Form.Item name="filename" label="Batch Label">
                    <Input placeholder="e.g. q4-leads-check.txt" />
                  </Form.Item>
                  <Form.Item
                    name="emailsText"
                    label="Email Addresses (one per line, comma, or semicolon separated)"
                    rules={[{ required: true, message: 'Enter at least one email address.' }]}
                  >
                    <Input.TextArea
                      rows={8}
                      placeholder={'alice@example.com\nbob@example.com'}
                    />
                  </Form.Item>
                </Form>
              ),
            },
          ]}
        />
      </Modal>

      <ResultDetailDrawer verificationId={detailId} onClose={() => setDetailId(null)} />
    </Flex>
  );
}
