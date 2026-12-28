'use client';

import { useEffect, useState } from 'react';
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
  Space,
  Tag,
  Typography,
} from 'antd';
import {
  ArrowLeftOutlined,
  EyeOutlined,
  FileTextOutlined,
  SaveOutlined,
} from '@ant-design/icons';
import { useUpdateTemplate } from '@/hooks/useTemplates';
import { useAuthStore } from '@/store/useAuthStore';
import { ROUTES } from '@/constants/routes';
import { getUserFriendlyErrorMessage } from '@/utils/handleApiError';
import { formatRelativeTime } from '@/utils/formatDate';
import {
  buildPlainTextDesign,
  extractPlainTextContent,
} from '../utils/templateModes';

const { Header, Content } = Layout;

export default function PlainTextEditor({ template }) {
  const router = useRouter();
  const { modal, notification } = App.useApp();
  const updateMutation = useUpdateTemplate();

  const membership = useAuthStore((state) => state.membership);
  const canUpdate = Boolean(membership?.role?.permissions?.templates?.update);
  const readOnly = !canUpdate;

  const [name, setName] = useState(template?.name || '');
  const [subject, setSubject] = useState(template?.subject ?? '');
  const [previewText, setPreviewText] = useState(template?.previewText ?? '');
  const [content, setContent] = useState(() => extractPlainTextContent(template));
  const [isDirty, setIsDirty] = useState(false);
  const [lastSavedAt, setLastSavedAt] = useState(template?.updatedAt || null);
  const [showPreview, setShowPreview] = useState(true);
  const [saveError, setSaveError] = useState('');

  useEffect(() => {
    setName(template?.name || '');
    setSubject(template?.subject ?? '');
    setPreviewText(template?.previewText ?? '');
    setContent(extractPlainTextContent(template));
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

  const wordCount = content.trim() ? content.trim().split(/\s+/).length : 0;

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
    setSaveError('');

    try {
      const updated = await updateMutation.mutateAsync({
        templateId: template.id,
        payload: {
          name: name.trim(),
          subject: subject.trim() || null,
          previewText: previewText.trim() || null,
          status: template.status || 'DRAFT',
          designJson: buildPlainTextDesign(content),
        },
      });
      setLastSavedAt(updated?.updatedAt || new Date().toISOString());
      setIsDirty(false);
      notification.success({
        title: 'Plain text email saved',
        description: `"${updated?.name || name}" has been updated.`,
        placement: 'topRight',
      });
    } catch (error) {
      const msg = getUserFriendlyErrorMessage(error, 'Failed to save plain text email.');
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
              style={{ maxWidth: 240, fontWeight: 600 }}
            />
            <Tag color="default" icon={<FileTextOutlined />} style={{ margin: 0 }}>
              Plain Text
            </Tag>
            <Badge status={isDirty ? 'warning' : 'success'} />
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              {isDirty ? 'Unsaved' : lastSavedAt ? `Saved ${formatRelativeTime(lastSavedAt)}` : 'Saved'}
            </Typography.Text>
          </Flex>

          <Space>
            <Button icon={<EyeOutlined />} onClick={() => setShowPreview((v) => !v)}>
              {showPreview ? 'Hide Preview' : 'Show Preview'}
            </Button>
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

      <Content style={{ padding: 20 }}>
        <Flex vertical gap="middle" style={{ maxWidth: 1180, margin: '0 auto' }}>
          {saveError ? (
            <Alert type="error" showIcon title="Save error" description={saveError} closable onClose={() => setSaveError('')} />
          ) : null}

          <Row gutter={[20, 20]}>
            <Col xs={24} lg={showPreview ? 13 : 24}>
              <Card title="Plain Text Message" style={{ borderRadius: 12 }}>
                <Form layout="vertical" disabled={readOnly}>
                  <Row gutter={[16, 0]}>
                    <Col xs={24} md={12}>
                      <Form.Item label="Subject Line">
                        <Input
                          maxLength={255}
                          value={subject}
                          placeholder="Keep it clear and personal"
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
                          placeholder="Short inbox snippet"
                          onChange={(e) => {
                            setPreviewText(e.target.value);
                            setIsDirty(true);
                          }}
                        />
                      </Form.Item>
                    </Col>
                  </Row>

                  <Form.Item label="Email Body">
                    <Input.TextArea
                      rows={16}
                      maxLength={10000}
                      value={content}
                      placeholder="Hi there,&#10;&#10;Write your plain-text message here..."
                      onChange={(e) => {
                        setContent(e.target.value);
                        setIsDirty(true);
                      }}
                    />
                  </Form.Item>

                  <Flex align="center" justify="space-between" wrap="wrap" gap="small">
                    <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                      {content.length} / 10,000 characters · {wordCount} {wordCount === 1 ? 'word' : 'words'}
                    </Typography.Text>
                    <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                      Tip: Keep paragraphs short and include full URLs (e.g. https://example.com).
                    </Typography.Text>
                  </Flex>
                </Form>
              </Card>
            </Col>

            {showPreview ? (
              <Col xs={24} lg={11}>
                <Card title="Inbox Preview" style={{ borderRadius: 12 }}>
                  <Flex vertical gap="small">
                    <Typography.Text>
                      <Typography.Text strong>Subject: </Typography.Text>
                      {subject.trim() || <Typography.Text type="secondary">No subject</Typography.Text>}
                    </Typography.Text>
                    <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                      {previewText.trim() || 'No preview text'}
                    </Typography.Text>
                    <Divider style={{ margin: '8px 0' }} />
                    <div
                      style={{
                        backgroundColor: '#FFFFFF',
                        padding: 16,
                        borderRadius: 8,
                        border: '1px solid #E2E8F0',
                        whiteSpace: 'pre-wrap',
                        wordBreak: 'break-word',
                        minHeight: 300,
                        fontFamily: 'Arial, Helvetica, sans-serif',
                        fontSize: 14,
                        lineHeight: 1.6,
                        color: '#1E293B',
                      }}
                    >
                      {content || 'Your plain-text message preview will appear here.'}
                    </div>
                  </Flex>
                </Card>
              </Col>
            ) : null}
          </Row>
        </Flex>
      </Content>
    </Layout>
  );
}
