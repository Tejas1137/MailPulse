'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  App,
  Badge,
  Button,
  Card,
  Empty,
  Flex,
  Input,
  Modal,
  Segmented,
  Space,
  Spin,
  Tabs,
  Tag,
  Typography,
} from 'antd';
import {
  CopyOutlined,
  DesktopOutlined,
  MobileOutlined,
  ReloadOutlined,
  WarningOutlined,
} from '@ant-design/icons';
import { useCompileTemplate } from '@/hooks/useTemplates';
import {
  extractFieldErrors,
  getUserFriendlyErrorMessage,
} from '@/utils/handleApiError';
import { cleanDesignForSave } from '../utils/designHelpers';

const VIEWPORT_OPTIONS = [
  {
    label: 'Desktop',
    value: 'desktop',
    icon: <DesktopOutlined />,
  },
  {
    label: 'Mobile',
    value: 'mobile',
    icon: <MobileOutlined />,
  },
];

function buildCompilePayload(designJson, subject, previewText) {
  return {
    designJson: cleanDesignForSave(designJson),
    subject: typeof subject === 'string' && subject.trim().length > 0 ? subject.trim() : null,
    previewText:
      typeof previewText === 'string' && previewText.trim().length > 0
        ? previewText.trim()
        : null,
  };
}

function formatWarningText(warning) {
  if (typeof warning === 'string') return warning;
  if (warning && typeof warning === 'object') {
    return warning.formattedMessage || warning.message || JSON.stringify(warning);
  }
  return String(warning);
}

export default function TemplatePreviewModal({
  open,
  templateId,
  templateName,
  subject,
  previewText,
  designJson,
  isDirty,
  onClose,
}) {
  const { notification } = App.useApp();
  const compileMutation = useCompileTemplate();

  const [viewport, setViewport] = useState('desktop');
  const [activeTab, setActiveTab] = useState('html');
  const [compiledResult, setCompiledResult] = useState(null);
  const [compiledSignature, setCompiledSignature] = useState(null);
  const [compileError, setCompileError] = useState(null);
  const [fieldErrors, setFieldErrors] = useState([]);

  const lastRequestedSigRef = useRef(null);

  const currentPayload = useMemo(() => {
    if (!designJson) return null;
    return buildCompilePayload(designJson, subject, previewText);
  }, [designJson, subject, previewText]);

  const currentSignature = useMemo(() => {
    if (!currentPayload) return '';
    return JSON.stringify(currentPayload);
  }, [currentPayload]);

  const isOutdated = Boolean(
    compiledSignature && currentSignature && compiledSignature !== currentSignature,
  );

  const runCompile = useCallback(async () => {
    if (!templateId || !currentPayload) return;

    const requestSig = currentSignature;
    lastRequestedSigRef.current = requestSig;
    setCompileError(null);
    setFieldErrors([]);

    try {
      const result = await compileMutation.mutateAsync({
        templateId,
        payload: currentPayload,
      });

      // Ignore stale responses if another compile was triggered later.
      if (lastRequestedSigRef.current !== requestSig) return;

      setCompiledResult({
        html: result?.html || '',
        plainText: result?.plainText || '',
        warnings: Array.isArray(result?.warnings) ? result.warnings : [],
        schemaVersion: result?.schemaVersion || 1,
      });
      setCompiledSignature(requestSig);
    } catch (error) {
      if (lastRequestedSigRef.current !== requestSig) return;

      setFieldErrors(extractFieldErrors(error));
      setCompileError(
        getUserFriendlyErrorMessage(
          error,
          'Could not compile the email preview. Please review your template and try again.',
        ),
      );
    }
  }, [templateId, currentPayload, currentSignature, compileMutation]);

  // Compile only when the modal opens and no fresh result exists for the current state.
  useEffect(() => {
    if (!open) {
      lastRequestedSigRef.current = null;
      return;
    }

    if (
      templateId &&
      currentPayload &&
      currentSignature !== compiledSignature &&
      currentSignature !== lastRequestedSigRef.current
    ) {
      runCompile();
    }
  }, [open, templateId, currentPayload, currentSignature, compiledSignature, runCompile]);

  const handleCopyPlainText = async () => {
    const text = compiledResult?.plainText || '';
    if (!text) return;

    try {
      await navigator.clipboard.writeText(text);
      notification.success({
        title: 'Plain text copied',
        description: 'The compiled plain-text fallback was copied to your clipboard.',
        placement: 'topRight',
      });
    } catch {
      notification.warning({
        title: 'Copy unavailable',
        description: 'Select the text manually and press Ctrl+C to copy.',
        placement: 'topRight',
      });
    }
  };

  const warnings = compiledResult?.warnings || [];
  const iframeWidth =
    viewport === 'mobile'
      ? '375px'
      : designJson?.globalStyles?.contentWidth || '680px';

  const tabItems = [
    {
      key: 'html',
      label: 'HTML Preview',
      children: (
        <Flex vertical gap="middle">
          <Flex align="center" justify="space-between" wrap="wrap" gap="small">
            <Segmented
              value={viewport}
              options={VIEWPORT_OPTIONS}
              onChange={(value) => setViewport(value)}
            />
            <Typography.Text type="secondary">
              Viewport: {viewport === 'mobile' ? '375px (Mobile)' : `${iframeWidth} (Desktop)`}
            </Typography.Text>
          </Flex>

          {compiledResult?.html ? (
            <Flex
              justify="center"
              style={{
                backgroundColor: '#F1F5F9',
                padding: 16,
                borderRadius: 8,
                overflowX: 'auto',
              }}
            >
              {/* Strictly sandboxed iframe: scripts and same-origin access are disabled. */}
              <iframe
                title={`Email preview (${viewport})`}
                sandbox=""
                referrerPolicy="no-referrer"
                srcDoc={compiledResult.html}
                style={{
                  width: iframeWidth,
                  maxWidth: '100%',
                  height: 540,
                  border: '1px solid #CBD5E1',
                  borderRadius: 8,
                  backgroundColor: '#FFFFFF',
                }}
              />
            </Flex>
          ) : (
            <Empty description="No compiled HTML available yet." />
          )}
        </Flex>
      ),
    },
    {
      key: 'text',
      label: 'Plain Text',
      children: (
        <Flex vertical gap="small">
          <Flex align="center" justify="space-between" wrap="wrap" gap="small">
            <Typography.Text type="secondary">
              Auto-generated fallback for email clients that do not render HTML.
            </Typography.Text>
            <Button
              size="small"
              icon={<CopyOutlined />}
              disabled={!compiledResult?.plainText}
              onClick={handleCopyPlainText}
            >
              Copy Plain Text
            </Button>
          </Flex>
          {compiledResult?.plainText ? (
            <Input.TextArea
              readOnly
              value={compiledResult.plainText}
              rows={18}
              aria-label="Compiled plain-text email preview"
            />
          ) : (
            <Empty description="No plain-text content generated for this template." />
          )}
        </Flex>
      ),
    },
    {
      key: 'warnings',
      label: (
        <Space size="small">
          <span>Warnings</span>
          <Badge count={warnings.length} showZero color={warnings.length > 0 ? '#D97706' : '#94A3B8'} />
        </Space>
      ),
      children:
        warnings.length === 0 ? (
          <Alert
            type="success"
            showIcon
            title="No compiler warnings"
            description="The email compiled cleanly without MJML warnings."
          />
        ) : (
          <Flex vertical gap="small">
            {warnings.map((warning, idx) => (
              <Alert
                key={idx}
                type="warning"
                showIcon
                icon={<WarningOutlined />}
                title={`Warning ${idx + 1}`}
                description={formatWarningText(warning)}
              />
            ))}
          </Flex>
        ),
    },
  ];

  return (
    <Modal
      open={open}
      title={
        <Flex align="center" gap="small" wrap="wrap">
          <span>Preview: {templateName || 'Untitled Template'}</span>
          {isDirty ? <Tag color="warning">Includes unsaved changes</Tag> : null}
        </Flex>
      }
      width={920}
      onCancel={onClose}
      destroyOnHidden
      footer={
        <Flex align="center" justify="space-between" wrap="wrap" gap="small">
          <Typography.Text type="secondary">
            Compilation checks layout syntax only and does not guarantee inbox delivery.
          </Typography.Text>
          <Space>
            <Button
              icon={<ReloadOutlined />}
              loading={compileMutation.isPending}
              onClick={runCompile}
            >
              Refresh Preview
            </Button>
            <Button type="primary" onClick={onClose}>
              Close
            </Button>
          </Space>
        </Flex>
      }
    >
      <Flex vertical gap="middle">
        <Card size="small">
          <Flex vertical gap={4}>
            <Typography.Text>
              <Typography.Text strong>Subject: </Typography.Text>
              {subject?.trim() ? subject.trim() : <Typography.Text type="secondary">No subject line</Typography.Text>}
            </Typography.Text>
            <Typography.Text>
              <Typography.Text strong>Preview Text: </Typography.Text>
              {previewText?.trim() ? previewText.trim() : <Typography.Text type="secondary">No preview text</Typography.Text>}
            </Typography.Text>
          </Flex>
        </Card>

        {isOutdated ? (
          <Alert
            type="warning"
            showIcon
            title="Preview is outdated"
            description="You edited this template after the last preview compile."
            action={
              <Button size="small" loading={compileMutation.isPending} onClick={runCompile}>
                Refresh
              </Button>
            }
          />
        ) : null}

        {warnings.length > 0 && activeTab !== 'warnings' ? (
          <Alert
            type="warning"
            showIcon
            title={`${warnings.length} compiler ${warnings.length === 1 ? 'warning' : 'warnings'} reported`}
            description="Review the Warnings tab for details."
            action={
              <Button size="small" onClick={() => setActiveTab('warnings')}>
                View Warnings
              </Button>
            }
          />
        ) : null}

        {compileError ? (
          <Alert
            type="error"
            showIcon
            title="Preview compilation failed"
            description={
              <Flex vertical gap="small">
                <Typography.Text>{compileError}</Typography.Text>
                {fieldErrors.length > 0 ? (
                  <Flex vertical gap={2}>
                    {fieldErrors.slice(0, 5).map((item, idx) => (
                      <Typography.Text key={idx} type="secondary">
                        {item.field}: {item.message}
                      </Typography.Text>
                    ))}
                  </Flex>
                ) : null}
              </Flex>
            }
            action={
              <Button size="small" danger onClick={runCompile}>
                Retry
              </Button>
            }
          />
        ) : null}

        {compileMutation.isPending && !compiledResult ? (
          <Flex vertical align="center" justify="center" gap="middle" style={{ minHeight: 320 }}>
            <Spin size="large" />
            <Typography.Text type="secondary">Compiling responsive email preview...</Typography.Text>
          </Flex>
        ) : (
          <Tabs
            activeKey={activeTab}
            onChange={(key) => setActiveTab(key)}
            items={tabItems}
          />
        )}
      </Flex>
    </Modal>
  );
}
