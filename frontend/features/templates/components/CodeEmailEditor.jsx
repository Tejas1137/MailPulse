'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Alert,
  App,
  Badge,
  Button,
  Card,
  Col,
  Divider,
  Flex,
  Form,
  Input,
  Layout,
  Row,
  Segmented,
  Space,
  Tag,
  Typography,
} from 'antd';
import {
  ArrowLeftOutlined,
  CodeOutlined,
  DesktopOutlined,
  MobileOutlined,
  SaveOutlined,
  UploadOutlined,
} from '@ant-design/icons';
import { useUpdateTemplate } from '@/hooks/useTemplates';
import { useAuthStore } from '@/store/useAuthStore';
import { ROUTES } from '@/constants/routes';
import { getUserFriendlyErrorMessage } from '@/utils/handleApiError';
import { formatRelativeTime } from '@/utils/formatDate';
import { TEMPLATE_LIMITS } from '../constants/blockCatalog';
import {
  buildCodeEditorDesign,
  extractCodeEditorHtml,
} from '../utils/templateModes';

const { Header, Content } = Layout;

const VIEWPORT_OPTIONS = [
  { label: 'Desktop', value: 'desktop', icon: <DesktopOutlined /> },
  { label: 'Mobile', value: 'mobile', icon: <MobileOutlined /> },
];

export default function CodeEmailEditor({ template }) {
  const router = useRouter();
  const fileInputRef = useRef(null);
  const { modal, notification } = App.useApp();
  const updateMutation = useUpdateTemplate();

  const membership = useAuthStore((state) => state.membership);
  const canUpdate = Boolean(membership?.role?.permissions?.templates?.update);
  const readOnly = !canUpdate;

  const [name, setName] = useState(template?.name || '');
  const [subject, setSubject] = useState(template?.subject ?? '');
  const [previewText, setPreviewText] = useState(template?.previewText ?? '');
  const [htmlSource, setHtmlSource] = useState(() => extractCodeEditorHtml(template));
  const [viewport, setViewport] = useState('desktop');
  const [isDirty, setIsDirty] = useState(false);
  const [lastSavedAt, setLastSavedAt] = useState(template?.updatedAt || null);
  const [saveError, setSaveError] = useState('');

  useEffect(() => {
    setName(template?.name || '');
    setSubject(template?.subject ?? '');
    setPreviewText(template?.previewText ?? '');
    setHtmlSource(extractCodeEditorHtml(template));
    setLastSavedAt(template?.updatedAt || null);
    setIsDirty(false);
  }, [template?.id]);

  useEffect(() => {
    if (!isDirty) return undefined;
    const handler = (event) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [isDirty]);

  const handleImportHtmlFile = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    if (!/\.(html?|txt)$/i.test(file.name)) {
      notification.error({
        title: 'Unsupported file type',
        description: 'Please select an .html or .htm file.',
        placement: 'topRight',
      });
      return;
    }

    const text = await file.text();
    if (text.length > TEMPLATE_LIMITS.MAX_CUSTOM_HTML_CHARS) {
      notification.warning({
        title: 'File exceeds 32 KB limit',
        description: `The current HTML block limit is ${TEMPLATE_LIMITS.MAX_CUSTOM_HTML_CHARS.toLocaleString()} characters.`,
        placement: 'topRight',
      });
      return;
    }

    setHtmlSource(text);
    setIsDirty(true);
    notification.success({
      title: 'HTML imported',
      description: `Loaded "${file.name}". Remember to click Save to persist and sanitize it.`,
      placement: 'topRight',
    });
  };

  const handleBack = () => {
    if (!isDirty) {
      router.push(ROUTES.TEMPLATES);
      return;
    }
    modal.confirm({
      title: 'Unsaved changes',
      content: 'You have unsaved changes. Leave without saving?',
      okText: 'Discard & Leave',
      okButtonProps: { danger: true },
      cancelText: 'Keep Editing',
      onOk: () => router.push(ROUTES.TEMPLATES),
    });
  };

  const handleSave = async () => {
    if (readOnly || updateMutation.isPending) return;
    if (!name.trim()) {
      setSaveError('Template name is required.');
      return;
    }
    if (htmlSource.length > TEMPLATE_LIMITS.MAX_CUSTOM_HTML_CHARS) {
      setSaveError(
        `HTML source cannot exceed ${TEMPLATE_LIMITS.MAX_CUSTOM_HTML_CHARS.toLocaleString()} characters.`,
      );
      return;
    }
    setSaveError('');

    try {
      const updated = await updateMutation.mutateAsync({
        templateId: template.id,
        payload: {
          name: name.trim(),
          subject: subject.trim() || null,
          previewText: previewText.trim() || null,
          status: template.status || 'DRAFT',
          designJson: buildCodeEditorDesign(htmlSource),
        },
      });
      setLastSavedAt(updated?.updatedAt || new Date().toISOString());
      setIsDirty(false);
      notification.success({
        title: 'HTML email saved',
        description: `"${updated?.name || name}" was saved and sanitized server-side.`,
        placement: 'topRight',
      });
    } catch (error) {
      const msg = getUserFriendlyErrorMessage(error, 'Failed to save HTML email.');
      setSaveError(msg);
      notification.error({
        title: 'Save failed',
        description: msg,
        placement: 'topRight',
      });
    }
  };

  return (
    <Layout style={{ minHeight: '100vh', backgroundColor: '#F1F5F9' }}>
      <Header
        style={{
          height: 60,
          lineHeight: '60px',
          padding: '0 16px',
          backgroundColor: '#FFFFFF',
          borderBottom: '1px solid #E2E8F0',
          position: 'sticky',
          top: 0,
          zIndex: 50,
        }}
      >
        <Flex align="center" justify="space-between" gap="small" style={{ height: '100%' }}>
          <Flex align="center" gap={8}>
            <Button type="text" icon={<ArrowLeftOutlined />} onClick={handleBack}>
              Templates
            </Button>
            <Divider orientation="vertical" style={{ margin: '0 4px', height: 22 }} />
            <Input
              variant="borderless"
              value={name}
              disabled={readOnly}
              maxLength={150}
              onChange={(e) => {
                setName(e.target.value);
                setIsDirty(true);
              }}
              style={{ maxWidth: 220, fontWeight: 600 }}
            />
            <Tag color="geekblue" icon={<CodeOutlined />} style={{ margin: 0 }}>
              Code Editor
            </Tag>
            <Badge status={isDirty ? 'warning' : 'success'} />
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              {isDirty ? 'Unsaved' : lastSavedAt ? `Saved ${formatRelativeTime(lastSavedAt)}` : 'Saved'}
            </Typography.Text>
          </Flex>

          <Space>
            {!readOnly ? (
              <>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".html,.htm,.txt"
                  onChange={handleImportHtmlFile}
                  style={{ display: 'none' }}
                />
                <Button
                  icon={<UploadOutlined />}
                  onClick={() => fileInputRef.current?.click()}
                >
                  Import HTML
                </Button>
              </>
            ) : null}
            <Button
              type="primary"
              icon={<SaveOutlined />}
              loading={updateMutation.isPending}
              disabled={readOnly || !isDirty}
              onClick={handleSave}
            >
              Save
            </Button>
          </Space>
        </Flex>
      </Header>

      <Content style={{ padding: 16 }}>
        <Flex vertical gap="small">
          <Alert
            type="info"
            showIcon
            title="Server-side HTML sanitization & 32 KB snippet storage"
            description="Scripts, iframes, and event handlers are automatically stripped during compilation. Storage currently uses the schemaVersion 1 HTML block (max 32,768 characters)."
          />

          {saveError ? (
            <Alert
              type="error"
              showIcon
              title="Save error"
              description={saveError}
              closable
              onClose={() => setSaveError('')}
            />
          ) : null}

          <Row gutter={[16, 16]}>
            <Col xs={24} lg={12}>
              <Card
                title="HTML Source"
                size="small"
                style={{ borderRadius: 12 }}
                extra={
                  <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                    {htmlSource.length.toLocaleString()} / {TEMPLATE_LIMITS.MAX_CUSTOM_HTML_CHARS.toLocaleString()} chars
                  </Typography.Text>
                }
              >
                <Form layout="vertical" disabled={readOnly} size="small">
                  <Row gutter={[12, 0]}>
                    <Col xs={24} md={12}>
                      <Form.Item label="Subject Line">
                        <Input
                          maxLength={255}
                          value={subject}
                          onChange={(e) => {
                            setSubject(e.target.value);
                            setIsDirty(true);
                          }}
                        />
                      </Form.Item>
                    </Col>
                    <Col xs={24} md={12}>
                      <Form.Item label="Preview Text">
                        <Input
                          maxLength={255}
                          value={previewText}
                          onChange={(e) => {
                            setPreviewText(e.target.value);
                            setIsDirty(true);
                          }}
                        />
                      </Form.Item>
                    </Col>
                  </Row>

                  <Form.Item label="HTML Markup" style={{ marginBottom: 0 }}>
                    <Input.TextArea
                      rows={20}
                      maxLength={TEMPLATE_LIMITS.MAX_CUSTOM_HTML_CHARS}
                      value={htmlSource}
                      placeholder='<table width="100%" style="background:#FFFFFF"><tr><td style="padding:24px"><h1>Hello World</h1></td></tr></table>'
                      onChange={(e) => {
                        setHtmlSource(e.target.value);
                        setIsDirty(true);
                      }}
                      style={{ fontFamily: 'Consolas, Monaco, "Courier New", monospace', fontSize: 12 }}
                    />
                  </Form.Item>
                </Form>
              </Card>
            </Col>

            <Col xs={24} lg={12}>
              <Card
                title="Live Sandboxed Preview"
                size="small"
                style={{ borderRadius: 12 }}
                extra={
                  <Segmented
                    size="small"
                    value={viewport}
                    options={VIEWPORT_OPTIONS}
                    onChange={setViewport}
                  />
                }
              >
                <Flex
                  justify="center"
                  style={{
                    backgroundColor: '#F1F5F9',
                    padding: 16,
                    borderRadius: 8,
                    overflowX: 'auto',
                  }}
                >
                  {/* Strictly sandboxed iframe: scripts and same-origin access disabled. */}
                  <iframe
                    title={`HTML source preview (${viewport})`}
                    sandbox=""
                    referrerPolicy="no-referrer"
                    srcDoc={htmlSource}
                    style={{
                      width: viewport === 'mobile' ? '375px' : '100%',
                      maxWidth: '100%',
                      height: 495,
                      border: '1px solid #CBD5E1',
                      borderRadius: 8,
                      backgroundColor: '#FFFFFF',
                    }}
                  />
                </Flex>
              </Card>
            </Col>
          </Row>
        </Flex>
      </Content>
    </Layout>
  );
}
