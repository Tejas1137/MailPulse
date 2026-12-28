'use client';

import { useEffect, useState } from 'react';
import {
  Alert,
  App,
  AutoComplete,
  Button,
  Card,
  Checkbox,
  Col,
  Divider,
  Flex,
  Modal,
  Progress,
  Radio,
  Result,
  Row,
  Select,
  Space,
  Statistic,
  Steps,
  Table,
  Tag,
  Typography,
  Upload,
} from 'antd';
import {
  CheckCircleOutlined,
  CloudUploadOutlined,
  DownloadOutlined,
  FileExcelOutlined,
  StopOutlined,
} from '@ant-design/icons';
import {
  useCancelImportJob,
  useConfirmImportJob,
  useImportJobDetail,
  useInvalidateAudienceCaches,
  usePreviewImportJob,
  useUploadImportFile,
  useValidateImportJob,
} from '@/hooks/useImports';
import { useContactLists, useTagsList } from '@/hooks/useAudience';
import {
  downloadImportErrorsCsv,
  downloadSampleImportTemplate,
} from '@/services/api/importsService';
import { getUserFriendlyErrorMessage } from '@/utils/handleApiError';
import { CONSENT_SOURCE_SUGGESTIONS } from '../constants/audienceConstants';

const MAX_SIZE_BYTES = 10 * 1024 * 1024;
const FINISHED_STATUSES = new Set([
  'COMPLETED',
  'COMPLETED_WITH_ERRORS',
  'FAILED',
  'CANCELLED',
]);

const TYPE_META = {
  CONTACTS: {
    title: 'Import Contacts',
    description: 'Upload a CSV or XLSX file to add or update contacts in your organization.',
    fields: [
      { key: 'email', label: 'Email Address', required: true },
      { key: 'firstName', label: 'First Name' },
      { key: 'lastName', label: 'Last Name' },
      { key: 'phone', label: 'Phone' },
      { key: 'company', label: 'Company' },
      { key: 'jobTitle', label: 'Job Title' },
      { key: 'country', label: 'Country' },
      { key: 'timezone', label: 'Timezone' },
      { key: 'consentStatus', label: 'Consent Status' },
      { key: 'consentSource', label: 'Consent Source' },
    ],
  },
  LIST_MEMBERS: {
    title: 'Import List Members',
    description: 'Match uploaded emails against existing contacts and add them to a contact list.',
    fields: [{ key: 'email', label: 'Email Address', required: true }],
  },
  TAG_ASSIGNMENTS: {
    title: 'Import Tag Assignments',
    description: 'Assign an existing tag (or create tags from file values) to matching contacts.',
    fields: [
      { key: 'email', label: 'Email Address', required: true },
      { key: 'tagName', label: 'Tag Name (if creating from file)' },
      { key: 'tagColor', label: 'Tag Color (optional hex)' },
    ],
  },
  CUSTOM_FIELDS: {
    title: 'Import Custom Field Definitions',
    description: 'Bulk-create organization custom field definitions from CSV or XLSX.',
    fields: [
      { key: 'name', label: 'Field Name', required: true },
      { key: 'key', label: 'Field Key (snake_case)', required: true },
      { key: 'fieldType', label: 'Field Type (TEXT/NUMBER/DATE/BOOLEAN/DROPDOWN)', required: true },
      { key: 'isRequired', label: 'Is Required (true/false)' },
      { key: 'options', label: 'Dropdown Options (pipe or comma separated)' },
    ],
  },
};

const CONTACT_MODE_OPTIONS = [
  { label: 'Create new & update existing', value: 'CREATE_AND_UPDATE' },
  { label: 'Create new only (skip existing)', value: 'SKIP_EXISTING' },
  { label: 'Update existing only (skip new)', value: 'UPDATE_EXISTING' },
  { label: 'Create new only (strict)', value: 'CREATE_ONLY' },
];

export default function UniversalImportModal({
  open,
  type = 'CONTACTS',
  defaultTargetId = null,
  onClose,
}) {
  const { notification } = App.useApp();
  const meta = TYPE_META[type] || TYPE_META.CONTACTS;
  const invalidateAudience = useInvalidateAudienceCaches();

  const [step, setStep] = useState(0);
  const [uploadPercent, setUploadPercent] = useState(0);
  const [errorMsg, setErrorMsg] = useState('');
  const [importJobId, setImportJobId] = useState(null);
  const [previewData, setPreviewData] = useState(null);
  const [columnMapping, setColumnMapping] = useState({});
  const [validationSummary, setValidationSummary] = useState(null);

  // Per-type configuration state
  const [contactMode, setContactMode] = useState('CREATE_AND_UPDATE');
  const [defaultConsentStatus, setDefaultConsentStatus] = useState('UNKNOWN');
  const [defaultConsentSource, setDefaultConsentSource] = useState('');
  const [targetListId, setTargetListId] = useState(defaultTargetId || null);
  const [createMissingContacts, setCreateMissingContacts] = useState(false);
  const [targetTagId, setTargetTagId] = useState(defaultTargetId || null);
  const [createTagsFromFile, setCreateTagsFromFile] = useState(false);

  const uploadMutation = useUploadImportFile();
  const previewMutation = usePreviewImportJob();
  const validateMutation = useValidateImportJob();
  const confirmMutation = useConfirmImportJob();
  const cancelMutation = useCancelImportJob();

  const { data: listsData } = useContactLists(
    { page: 1, limit: 100 },
    { enabled: open && type === 'LIST_MEMBERS' },
  );
  const { data: tagsData } = useTagsList({
    enabled: open && type === 'TAG_ASSIGNMENTS',
  });

  const { data: liveJob } = useImportJobDetail(importJobId, {
    enabled: open && step === 3 && Boolean(importJobId),
  });

  useEffect(() => {
    if (open) {
      setStep(0);
      setUploadPercent(0);
      setErrorMsg('');
      setImportJobId(null);
      setPreviewData(null);
      setColumnMapping({});
      setValidationSummary(null);
      setContactMode('CREATE_AND_UPDATE');
      setDefaultConsentStatus('UNKNOWN');
      setDefaultConsentSource('');
      setTargetListId(type === 'LIST_MEMBERS' ? defaultTargetId || null : null);
      setCreateMissingContacts(false);
      setTargetTagId(type === 'TAG_ASSIGNMENTS' ? defaultTargetId || null : null);
      setCreateTagsFromFile(false);
    }
  }, [open, type, defaultTargetId]);

  // Refresh tables automatically when background worker reaches a terminal status.
  useEffect(() => {
    if (liveJob?.status && FINISHED_STATUSES.has(liveJob.status)) {
      invalidateAudience();
    }
  }, [liveJob?.status]);

  const buildConfig = () => {
    if (type === 'CONTACTS') {
      return {
        mode: contactMode,
        defaultConsentStatus,
        defaultConsentSource: defaultConsentSource.trim() || null,
      };
    }
    if (type === 'LIST_MEMBERS') {
      return {
        listId: targetListId || undefined,
        createMissingContacts: Boolean(createMissingContacts),
      };
    }
    if (type === 'TAG_ASSIGNMENTS') {
      return {
        tagId: !createTagsFromFile ? targetTagId || undefined : undefined,
        createTagsFromFile: Boolean(createTagsFromFile),
      };
    }
    return { skipExistingKeys: true };
  };

  const handleSampleDownload = async (format) => {
    try {
      await downloadSampleImportTemplate(type, format);
    } catch (err) {
      notification.error({
        title: 'Sample download failed',
        description: getUserFriendlyErrorMessage(err),
        placement: 'topRight',
      });
    }
  };

  const handleBeforeUpload = (file) => {
    setErrorMsg('');
    const lower = String(file.name || '').toLowerCase();
    if (!lower.endsWith('.csv') && !lower.endsWith('.xlsx')) {
      setErrorMsg('Only .csv and .xlsx files are supported.');
      return Upload.LIST_IGNORE;
    }
    if (file.size > MAX_SIZE_BYTES) {
      setErrorMsg('File exceeds the 10 MB maximum size limit.');
      return Upload.LIST_IGNORE;
    }
    if (file.size === 0) {
      setErrorMsg('File is empty.');
      return Upload.LIST_IGNORE;
    }
    return true;
  };

  const handleUpload = async ({ file, onSuccess, onError }) => {
    setErrorMsg('');
    setUploadPercent(10);
    try {
      const staged = await uploadMutation.mutateAsync({
        file,
        type,
        onUploadProgress: (pct) => setUploadPercent(pct),
      });
      setImportJobId(staged.id);
      const preview = await previewMutation.mutateAsync(staged.id);
      setPreviewData(preview);
      setColumnMapping(preview.suggestedMapping || {});
      setStep(1);
      onSuccess?.(staged);
    } catch (err) {
      const msg = getUserFriendlyErrorMessage(err, 'Failed to upload or parse file.');
      setErrorMsg(msg);
      onError?.(err);
    } finally {
      setTimeout(() => setUploadPercent(0), 400);
    }
  };

  const handleValidate = async () => {
    setErrorMsg('');
    if (type === 'LIST_MEMBERS' && !targetListId) {
      setErrorMsg('Please select a target contact list before validating.');
      return;
    }
    if (type === 'TAG_ASSIGNMENTS' && !createTagsFromFile && !targetTagId) {
      setErrorMsg('Please select an existing tag or enable creating tags from the file.');
      return;
    }
    if (type === 'TAG_ASSIGNMENTS' && createTagsFromFile && !columnMapping.tagName) {
      setErrorMsg('Please map the Tag Name column when creating tags from the file.');
      return;
    }
    if (
      type === 'CONTACTS' &&
      defaultConsentStatus === 'GRANTED' &&
      !defaultConsentSource.trim()
    ) {
      setErrorMsg('Consent Source is required when Default Consent Status is Granted.');
      return;
    }

    try {
      const cleanMapping = {};
      for (const [k, v] of Object.entries(columnMapping)) {
        cleanMapping[k] = v || null;
      }
      const summary = await validateMutation.mutateAsync({
        importId: importJobId,
        columnMapping: cleanMapping,
        config: buildConfig(),
      });
      setValidationSummary(summary);
      setStep(2);
    } catch (err) {
      setErrorMsg(getUserFriendlyErrorMessage(err, 'Validation failed.'));
    }
  };

  const handleConfirmImport = async () => {
    setErrorMsg('');
    try {
      const cleanMapping = {};
      for (const [k, v] of Object.entries(columnMapping)) {
        cleanMapping[k] = v || null;
      }
      await confirmMutation.mutateAsync({
        importId: importJobId,
        columnMapping: cleanMapping,
        config: buildConfig(),
      });
      setStep(3);
    } catch (err) {
      setErrorMsg(getUserFriendlyErrorMessage(err, 'Could not start background import.'));
    }
  };

  const handleCancelJob = async () => {
    if (!importJobId) return;
    try {
      await cancelMutation.mutateAsync(importJobId);
      notification.info({
        title: 'Cancellation requested',
        description: 'The import will stop safely after the current batch.',
        placement: 'topRight',
      });
    } catch (err) {
      notification.error({
        title: 'Could not cancel import',
        description: getUserFriendlyErrorMessage(err),
        placement: 'topRight',
      });
    }
  };

  const handleDownloadErrors = async () => {
    if (!importJobId) return;
    try {
      await downloadImportErrorsCsv(importJobId);
    } catch (err) {
      notification.error({
        title: 'Error report download failed',
        description: getUserFriendlyErrorMessage(err),
        placement: 'topRight',
      });
    }
  };

  const headers = previewData?.headers || [];
  const headerOptions = [
    { label: '— Skip / Not mapped —', value: '' },
    ...headers.map((h) => ({ label: h, value: h })),
  ];

  const mappingFields = [
    ...meta.fields,
    ...(type === 'CONTACTS'
      ? (previewData?.customFields || []).map((cf) => ({
          key: `cf:${cf.key}`,
          label: `${cf.name} (custom: ${cf.key})`,
          required: cf.isRequired,
        }))
      : []),
  ];

  const previewColumns = headers.slice(0, 8).map((h) => ({
    title: h,
    dataIndex: h,
    key: h,
    ellipsis: true,
    render: (v) => (v !== undefined && v !== '' ? String(v) : '—'),
  }));

  const progressPct =
    liveJob?.totalRows > 0
      ? Math.min(100, Math.round(((liveJob.processedRows || 0) * 100) / liveJob.totalRows))
      : 0;
  const isJobActive =
    liveJob?.status === 'QUEUED' || liveJob?.status === 'PROCESSING' || !liveJob;

  return (
    <Modal
      open={open}
      title={
        <Space>
          <FileExcelOutlined style={{ color: '#4F46E5' }} />
          <span>{meta.title}</span>
        </Space>
      }
      width={880}
      onCancel={onClose}
      destroyOnHidden
      footer={
        step === 0 ? (
          <Button onClick={onClose}>Close</Button>
        ) : step === 1 ? (
          <Space>
            <Button onClick={() => setStep(0)}>Back</Button>
            <Button
              type="primary"
              loading={validateMutation.isPending}
              onClick={handleValidate}
            >
              Validate &amp; Review
            </Button>
          </Space>
        ) : step === 2 ? (
          <Space>
            <Button onClick={() => setStep(1)}>Back to Mapping</Button>
            <Button
              type="primary"
              icon={<CheckCircleOutlined />}
              loading={confirmMutation.isPending}
              disabled={
                type !== 'CUSTOM_FIELDS' &&
                validationSummary?.providerConfigured === false &&
                (validationSummary?.requiresProviderVerificationCount || 0) > 0
              }
              onClick={handleConfirmImport}
            >
              Start Background Import
            </Button>
          </Space>
        ) : (
          <Space>
            {isJobActive ? (
              <Button
                danger
                icon={<StopOutlined />}
                loading={cancelMutation.isPending}
                onClick={handleCancelJob}
              >
                Cancel Import
              </Button>
            ) : null}
            {liveJob?.failedRows > 0 || liveJob?.skippedRows > 0 ? (
              <Button icon={<DownloadOutlined />} onClick={handleDownloadErrors}>
                Download Error Report (CSV)
              </Button>
            ) : null}
            <Button type="primary" onClick={onClose}>
              Done
            </Button>
          </Space>
        )
      }
    >
      <Flex vertical gap="middle">
        <Steps
          size="small"
          current={step}
          items={[
            { title: 'Upload File' },
            { title: 'Preview & Map' },
            { title: 'Validate' },
            { title: 'Import & Report' },
          ]}
        />

        {errorMsg ? (
          <Alert
            type="error"
            showIcon
            closable
            title="Import Error"
            description={errorMsg}
            onClose={() => setErrorMsg('')}
          />
        ) : null}

        {step === 0 ? (
          <Flex vertical gap="middle">
            <Typography.Text type="secondary">{meta.description}</Typography.Text>

            <Upload.Dragger
              accept=".csv,.xlsx"
              multiple={false}
              showUploadList={false}
              disabled={uploadMutation.isPending || previewMutation.isPending}
              beforeUpload={handleBeforeUpload}
              customRequest={handleUpload}
            >
              <Flex vertical align="center" gap={6} style={{ padding: '16px 24px' }}>
                <CloudUploadOutlined style={{ fontSize: 34, color: '#4F46E5' }} />
                <Typography.Text strong>
                  {uploadMutation.isPending || previewMutation.isPending
                    ? 'Uploading and parsing spreadsheet...'
                    : 'Click or drag a CSV or XLSX file here'}
                </Typography.Text>
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                  Accepted: .csv, .xlsx · Max 10 MB · Max 50,000 rows · Formula-safe processing
                </Typography.Text>
              </Flex>
            </Upload.Dragger>

            {uploadPercent > 0 ? (
              <Progress percent={uploadPercent} size="small" status="active" />
            ) : null}

            <Card size="small" title="Sample Templates (Dummy Example Rows)">
              <Space wrap>
                <Button
                  size="small"
                  icon={<DownloadOutlined />}
                  onClick={() => handleSampleDownload('csv')}
                >
                  Download CSV Sample
                </Button>
                <Button
                  size="small"
                  icon={<DownloadOutlined />}
                  onClick={() => handleSampleDownload('xlsx')}
                >
                  Download XLSX Sample
                </Button>
              </Space>
            </Card>
          </Flex>
        ) : null}

        {step === 1 && previewData ? (
          <Flex vertical gap="middle">
            <Alert
              type="info"
              showIcon
              title={`Loaded "${previewData.originalFilename}" — ${previewData.totalRows} data row(s) detected`}
              description="Review the preview below, map columns, and configure import rules."
            />

            {type === 'LIST_MEMBERS' ? (
              <Card size="small" title="Target Contact List">
                <Flex vertical gap="small">
                  <Select
                    placeholder="Select an existing contact list..."
                    value={targetListId}
                    onChange={setTargetListId}
                    showSearch
                    optionFilterProp="label"
                    options={(listsData?.items || []).map((l) => ({
                      label: `${l.name} (${l.contactCount ?? 0} contacts)`,
                      value: l.id,
                    }))}
                  />
                  <Checkbox
                    checked={createMissingContacts}
                    onChange={(e) => setCreateMissingContacts(e.target.checked)}
                  >
                    Also create missing contacts for unmatched emails (starts as Pending / Unknown consent)
                  </Checkbox>
                </Flex>
              </Card>
            ) : null}

            {type === 'TAG_ASSIGNMENTS' ? (
              <Card size="small" title="Tag Assignment Mode">
                <Flex vertical gap="small">
                  <Radio.Group
                    value={createTagsFromFile ? 'fromFile' : 'existing'}
                    onChange={(e) => setCreateTagsFromFile(e.target.value === 'fromFile')}
                  >
                    <Radio value="existing">Assign an existing tag</Radio>
                    <Radio value="fromFile">Create / match tags from file column</Radio>
                  </Radio.Group>
                  {!createTagsFromFile ? (
                    <Select
                      placeholder="Select an existing tag..."
                      value={targetTagId}
                      onChange={setTargetTagId}
                      showSearch
                      optionFilterProp="label"
                      options={(tagsData?.items || []).map((t) => ({
                        label: t.name,
                        value: t.id,
                      }))}
                    />
                  ) : null}
                </Flex>
              </Card>
            ) : null}

            {type === 'CONTACTS' ? (
              <Card size="small" title="Import Behavior & Consent (GDPR / India DPDP)">
                <Row gutter={[12, 12]}>
                  <Col xs={24} md={12}>
                    <Typography.Text strong style={{ display: 'block', marginBottom: 4 }}>
                      Duplicate / Existing Contact Behavior
                    </Typography.Text>
                    <Select
                      style={{ width: '100%' }}
                      value={contactMode}
                      onChange={setContactMode}
                      options={CONTACT_MODE_OPTIONS}
                    />
                  </Col>
                  <Col xs={24} md={12}>
                    <Typography.Text strong style={{ display: 'block', marginBottom: 4 }}>
                      Default Consent Status (for rows without column)
                    </Typography.Text>
                    <Select
                      style={{ width: '100%' }}
                      value={defaultConsentStatus}
                      onChange={setDefaultConsentStatus}
                      options={[
                        { label: 'Unknown (Recommended default)', value: 'UNKNOWN' },
                        { label: 'Denied', value: 'DENIED' },
                        { label: 'Granted (requires source)', value: 'GRANTED' },
                      ]}
                    />
                  </Col>
                  {defaultConsentStatus === 'GRANTED' ? (
                    <Col xs={24}>
                      <Typography.Text strong style={{ display: 'block', marginBottom: 4 }}>
                        Consent Source / Evidence (Required)
                      </Typography.Text>
                      <AutoComplete
                        style={{ width: '100%' }}
                        value={defaultConsentSource}
                        onChange={setDefaultConsentSource}
                        options={CONSENT_SOURCE_SUGGESTIONS}
                        placeholder="e.g. website_signup_form"
                      />
                    </Col>
                  ) : null}
                  <Col xs={24}>
                    <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                      Existing Withdrawn or Denied consent is strictly preserved and never silently changed to Granted.
                    </Typography.Text>
                  </Col>
                </Row>
              </Card>
            ) : null}

            <Card size="small" title="Column Mapping">
              <Row gutter={[12, 10]}>
                {mappingFields.map((field) => (
                  <Col key={field.key} xs={24} md={12}>
                    <Flex align="center" justify="space-between" gap="small">
                      <Typography.Text style={{ minWidth: 170 }}>
                        {field.label}
                        {field.required ? <Typography.Text type="danger"> *</Typography.Text> : null}
                      </Typography.Text>
                      <Select
                        size="small"
                        style={{ flex: 1, minWidth: 140 }}
                        value={columnMapping[field.key] || ''}
                        options={headerOptions}
                        onChange={(val) =>
                          setColumnMapping((prev) => ({ ...prev, [field.key]: val || null }))
                        }
                      />
                    </Flex>
                  </Col>
                ))}
              </Row>
            </Card>

            <Card size="small" title="File Preview (First 10 Rows)">
              <Table
                rowKey="rowNumber"
                size="small"
                columns={previewColumns}
                dataSource={previewData.previewRows || []}
                pagination={false}
                scroll={{ x: 'max-content' }}
              />
            </Card>
          </Flex>
        ) : null}

        {step === 2 && validationSummary ? (
          <Flex vertical gap="middle">
            <Row gutter={[12, 12]}>
              <Col xs={12} sm={6}>
                <Card size="small">
                  <Statistic title="Total Rows" value={validationSummary.totalRows ?? 0} />
                </Card>
              </Col>
              <Col xs={12} sm={6}>
                <Card size="small">
                  <Statistic title="Valid Rows" value={validationSummary.validRows ?? 0} />
                </Card>
              </Col>
              <Col xs={12} sm={6}>
                <Card size="small">
                  <Statistic title="Invalid Rows" value={validationSummary.invalidRows ?? 0} />
                </Card>
              </Col>
              <Col xs={12} sm={6}>
                <Card size="small">
                  <Statistic
                    title="Duplicates in File"
                    value={validationSummary.duplicateInFile ?? 0}
                  />
                </Card>
              </Col>
              {type === 'CONTACTS' ? (
                <>
                  <Col xs={12} sm={6}>
                    <Card size="small">
                      <Statistic
                        title="Existing Matches"
                        value={validationSummary.existingMatches ?? 0}
                      />
                    </Card>
                  </Col>
                  <Col xs={12} sm={6}>
                    <Card size="small">
                      <Statistic
                        title="Estimated New"
                        value={validationSummary.newContactsEstimate ?? 0}
                      />
                    </Card>
                  </Col>
                </>
              ) : null}
              {type === 'LIST_MEMBERS' || type === 'TAG_ASSIGNMENTS' ? (
                <>
                  <Col xs={12} sm={6}>
                    <Card size="small">
                      <Statistic
                        title="Matched Contacts"
                        value={validationSummary.matchedContacts ?? 0}
                      />
                    </Card>
                  </Col>
                  <Col xs={12} sm={6}>
                    <Card size="small">
                      <Statistic
                        title="Unmatched"
                        value={validationSummary.unmatchedContacts ?? 0}
                      />
                    </Card>
                  </Col>
                </>
              ) : null}
              {type === 'CUSTOM_FIELDS' ? (
                <>
                  <Col xs={12} sm={6}>
                    <Card size="small">
                      <Statistic
                        title="Existing Keys (Skip)"
                        value={validationSummary.existingMatches ?? 0}
                      />
                    </Card>
                  </Col>
                  <Col xs={12} sm={6}>
                    <Card size="small">
                      <Statistic
                        title="New Definitions"
                        value={validationSummary.newFieldsEstimate ?? 0}
                      />
                    </Card>
                  </Col>
                </>
              ) : null}
            </Row>

            {type !== 'CUSTOM_FIELDS' &&
            validationSummary.providerConfigured === false &&
            (validationSummary.requiresProviderVerificationCount || 0) > 0 ? (
              <Alert
                type="error"
                showIcon
                title="PROVIDER_NOT_CONFIGURED — Cannot confirm import"
                description={`${validationSummary.requiresProviderVerificationCount} email(s) are unverified or expired, and no email verification provider is configured in backend/.env (EMAIL_VERIFIER_PROVIDER / EMAIL_VERIFIER_API_KEY). Configure a provider to verify them before importing.`}
              />
            ) : null}

            {validationSummary.verificationSummary ? (
              <Card size="small" title="Email Verification Gate Breakdown">
                <Row gutter={[10, 10]}>
                  {[
                    { title: 'VALID', val: validationSummary.verificationSummary.validCount },
                    { title: 'CATCH_ALL (Warn)', val: validationSummary.verificationSummary.catchAllCount },
                    { title: 'INVALID', val: validationSummary.verificationSummary.invalidCount },
                    { title: 'UNKNOWN (Held)', val: validationSummary.verificationSummary.unknownCount },
                    { title: 'SPAMTRAP', val: validationSummary.verificationSummary.spamtrapCount },
                    { title: 'ABUSE', val: validationSummary.verificationSummary.abuseCount },
                    { title: 'DO_NOT_MAIL', val: validationSummary.verificationSummary.doNotMailCount },
                    { title: 'DISPOSABLE', val: validationSummary.verificationSummary.disposableCount },
                    { title: 'ROLE_BASED', val: validationSummary.verificationSummary.roleBasedCount },
                    { title: 'Other Rejected', val: validationSummary.verificationSummary.otherRejectedCount },
                    { title: 'Missing Verification', val: validationSummary.verificationSummary.unverifiedCount },
                    { title: 'Expired Verification', val: validationSummary.verificationSummary.expiredCount },
                  ].map((s) => (
                    <Col key={s.title} xs={12} sm={6}>
                      <Statistic title={s.title} value={s.val ?? 0} />
                    </Col>
                  ))}
                </Row>
                {validationSummary.verificationSummary.catchAllCount > 0 ? (
                  <Alert
                    type="warning"
                    showIcon
                    style={{ marginTop: 12 }}
                    title={`${validationSummary.verificationSummary.catchAllCount} CATCH_ALL address(es) detected`}
                    description="Catch-all domains are allowed with caution and tracked separately from VALID addresses."
                  />
                ) : null}
              </Card>
            ) : null}

            {Array.isArray(validationSummary.sampleErrors) &&
            validationSummary.sampleErrors.length > 0 ? (
              <Card size="small" title="Sample Validation Issues (First 25)">
                <Table
                  rowKey={(r) => `${r.rowNumber}-${r.errorCode}`}
                  size="small"
                  pagination={false}
                  dataSource={validationSummary.sampleErrors}
                  columns={[
                    { title: 'Row', dataIndex: 'rowNumber', width: 70 },
                    { title: 'Value', dataIndex: 'email', width: 200, render: (v) => v || '—' },
                    { title: 'Code', dataIndex: 'errorCode', width: 170, render: (v) => <Tag>{v}</Tag> },
                    { title: 'Message', dataIndex: 'message' },
                  ]}
                />
              </Card>
            ) : (
              <Alert
                type="success"
                showIcon
                title="All checked rows look valid!"
                description="Click Start Background Import to process this file safely in BullMQ."
              />
            )}
          </Flex>
        ) : null}

        {step === 3 ? (
          <Flex vertical gap="middle">
            {isJobActive ? (
              <Card>
                <Flex vertical gap="small" align="center">
                  <Typography.Title level={5} style={{ margin: 0 }}>
                    {liveJob?.status === 'PROCESSING'
                      ? 'Processing import in background...'
                      : 'Queued for background processing...'}
                  </Typography.Title>
                  <Progress
                    percent={progressPct}
                    status="active"
                    style={{ width: '100%' }}
                  />
                  <Typography.Text type="secondary">
                    Processed {liveJob?.processedRows ?? 0} of {liveJob?.totalRows ?? 0} row(s)
                  </Typography.Text>
                </Flex>
              </Card>
            ) : (
              <Result
                status={
                  liveJob.status === 'COMPLETED'
                    ? 'success'
                    : liveJob.status === 'COMPLETED_WITH_ERRORS'
                      ? 'warning'
                      : liveJob.status === 'CANCELLED'
                        ? 'info'
                        : 'error'
                }
                title={`Import ${liveJob.status.replace(/_/g, ' ')}`}
                subTitle={liveJob.errorSummary || `Finished processing ${liveJob.totalRows} row(s).`}
              />
            )}

            <Divider style={{ margin: '4px 0' }} />

            <Row gutter={[12, 12]}>
              <Col xs={12} sm={6}>
                <Card size="small">
                  <Statistic title="Total" value={liveJob?.totalRows ?? 0} />
                </Card>
              </Col>
              <Col xs={12} sm={6}>
                <Card size="small">
                  <Statistic title="Successful" value={liveJob?.successfulRows ?? 0} />
                </Card>
              </Col>
              <Col xs={12} sm={6}>
                <Card size="small">
                  <Statistic title="Created" value={liveJob?.createdCount ?? 0} />
                </Card>
              </Col>
              <Col xs={12} sm={6}>
                <Card size="small">
                  <Statistic title="Updated" value={liveJob?.updatedCount ?? 0} />
                </Card>
              </Col>
              <Col xs={12} sm={6}>
                <Card size="small">
                  <Statistic title="Duplicates" value={liveJob?.duplicateCount ?? 0} />
                </Card>
              </Col>
              <Col xs={12} sm={6}>
                <Card size="small">
                  <Statistic title="Skipped" value={liveJob?.skippedRows ?? 0} />
                </Card>
              </Col>
              <Col xs={12} sm={6}>
                <Card size="small">
                  <Statistic title="Failed" value={liveJob?.failedRows ?? 0} />
                </Card>
              </Col>
            </Row>

            {liveJob?.verificationSummary ? (
              <Card size="small" title="Email Verification Gate Breakdown">
                <Row gutter={[10, 10]}>
                  {[
                    { title: 'VALID', val: liveJob.verificationSummary.validCount },
                    { title: 'CATCH_ALL (Warn)', val: liveJob.verificationSummary.catchAllCount },
                    { title: 'INVALID', val: liveJob.verificationSummary.invalidCount },
                    { title: 'UNKNOWN (Held)', val: liveJob.verificationSummary.unknownCount },
                    { title: 'SPAMTRAP', val: liveJob.verificationSummary.spamtrapCount },
                    { title: 'ABUSE', val: liveJob.verificationSummary.abuseCount },
                    { title: 'DO_NOT_MAIL', val: liveJob.verificationSummary.doNotMailCount },
                    { title: 'DISPOSABLE', val: liveJob.verificationSummary.disposableCount },
                    { title: 'ROLE_BASED', val: liveJob.verificationSummary.roleBasedCount },
                    { title: 'Other Rejected', val: liveJob.verificationSummary.otherRejectedCount },
                    { title: 'Missing Verification', val: liveJob.verificationSummary.unverifiedCount },
                    { title: 'Expired Verification', val: liveJob.verificationSummary.expiredCount },
                    { title: 'Provider Failures', val: liveJob.verificationSummary.providerErrorCount },
                  ].map((s) => (
                    <Col key={s.title} xs={12} sm={6}>
                      <Statistic title={s.title} value={s.val ?? 0} />
                    </Col>
                  ))}
                </Row>
              </Card>
            ) : null}
          </Flex>
        ) : null}
      </Flex>
    </Modal>
  );
}
