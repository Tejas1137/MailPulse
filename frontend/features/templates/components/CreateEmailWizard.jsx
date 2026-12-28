'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Alert,
  App,
  Button,
  Card,
  Col,
  Flex,
  Form,
  Input,
  Result,
  Row,
  Space,
  Steps,
  Tag,
  Typography,
} from 'antd';
import {
  ArrowLeftOutlined,
  ArrowRightOutlined,
  BulbOutlined,
  CheckCircleFilled,
  CodeOutlined,
  DragOutlined,
  FileTextOutlined,
  MailOutlined,
  WifiOutlined,
} from '@ant-design/icons';
import PageHeader from '@/components/layout/PageHeader';
import { useCreateTemplate } from '@/hooks/useTemplates';
import { useAuthStore } from '@/store/useAuthStore';
import { ROUTES } from '@/constants/routes';
import { getUserFriendlyErrorMessage } from '@/utils/handleApiError';
import {
  STARTER_BLUEPRINTS,
  getBlueprintDesign,
} from '../constants/starterBlueprints';
import {
  buildCodeEditorDesign,
  buildPlainTextDesign,
} from '../utils/templateModes';
import TemplateThumbnailPreview from './TemplateThumbnailPreview';
import SmartDesignWizard from './SmartDesignWizard';
import RssEmailWizard from './RssEmailWizard';

const EMAIL_TYPES = [
  {
    key: 'regular',
    title: 'Regular Email',
    badge: 'Most Popular',
    badgeColor: 'geekblue',
    icon: <MailOutlined style={{ fontSize: 26, color: '#4F46E5' }} />,
    accentBg: '#EEF2FF',
    description: 'Create a standard email campaign manually with full creative control.',
    highlights: [
      'Drag & Drop visual email builder',
      'Simple Plain Text message editor',
      'Custom HTML Code editor',
    ],
    cta: 'Choose Regular Email',
  },
  {
    key: 'smart',
    title: 'Smart Design Email',
    badge: 'Guided Setup',
    badgeColor: 'purple',
    icon: <BulbOutlined style={{ fontSize: 26, color: '#7C3AED' }} />,
    accentBg: '#F5F3FF',
    description: 'Walk through a guided brand and content wizard to produce 3 tailored designs.',
    highlights: [
      'Purpose, business & brand color setup',
      '3 distinct layout alternatives to pick from',
      'AI provider not connected yet (manual mode)',
    ],
    cta: 'Start Smart Design',
  },
  {
    key: 'rss',
    title: 'RSS Email',
    badge: 'Draft Workflow',
    badgeColor: 'warning',
    icon: <WifiOutlined style={{ fontSize: 26, color: '#D97706' }} />,
    accentBg: '#FFFBEB',
    description: 'Pull articles from a public RSS or Atom feed into a clean email digest draft.',
    highlights: [
      'SSRF-protected feed validation & sanitization',
      'Choose article fields & preview digest',
      'Auto-scheduling requires upcoming phase',
    ],
    cta: 'Set Up RSS Digest',
  },
];

const REGULAR_EDITORS = [
  {
    key: 'drag-drop',
    title: 'Drag & Drop Editor',
    audience: 'Best for marketers & teams creating rich, responsive layouts.',
    icon: <DragOutlined style={{ fontSize: 22, color: '#4F46E5' }} />,
    accentBg: '#EEF2FF',
    features: ['Visual sections & columns', 'Prebuilt marketing blocks', 'Mobile & desktop preview'],
  },
  {
    key: 'plain-text',
    title: 'Plain Text Editor',
    audience: 'Best for personal outreach, founder notes & quick text updates.',
    icon: <FileTextOutlined style={{ fontSize: 22, color: '#0F172A' }} />,
    accentBg: '#F1F5F9',
    features: ['Focused distraction-free writing', 'Character & word counters', 'Clean inbox preview'],
  },
  {
    key: 'code',
    title: 'Code Editor',
    audience: 'Best for developers pasting or importing custom HTML email markup.',
    icon: <CodeOutlined style={{ fontSize: 22, color: '#059669' }} />,
    accentBg: '#ECFDF5',
    features: ['Live sandboxed desktop/mobile preview', 'Import .html files', 'Server-side XSS sanitization'],
  },
];

const WIZARD_STEPS = [
  { title: 'Email Type' },
  { title: 'Editor / Setup' },
  { title: 'Design' },
  { title: 'Review' },
];

export default function CreateEmailWizard() {
  const router = useRouter();
  const { notification } = App.useApp();
  const createMutation = useCreateTemplate();

  const membership = useAuthStore((state) => state.membership);
  const canCreate = Boolean(membership?.role?.permissions?.templates?.create);

  const [emailType, setEmailType] = useState(null); // null | 'regular' | 'smart' | 'rss'
  const [regularStep, setRegularStep] = useState('editor'); // 'editor' | 'details'
  const [selectedEditor, setSelectedEditor] = useState('drag-drop');
  const [selectedBlueprint, setSelectedBlueprint] = useState('blank');
  const [name, setName] = useState('');
  const [subject, setSubject] = useState('');
  const [previewText, setPreviewText] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const topStepIndex = !emailType
    ? 0
    : emailType === 'regular'
      ? regularStep === 'editor'
        ? 1
        : 2
      : emailType === 'smart'
        ? 2
        : 1;

  const createAndOpen = async (payload, modeQuery) => {
    setErrorMsg('');
    const created = await createMutation.mutateAsync(payload);
    notification.success({
      title: 'Email created',
      description: `"${created?.name || payload.name}" is ready to edit.`,
      placement: 'topRight',
    });

    if (created?.id) {
      const base = ROUTES.TEMPLATE_EDITOR(created.id);
      router.push(modeQuery ? `${base}?mode=${modeQuery}` : base);
    } else {
      router.push(ROUTES.TEMPLATES);
    }
  };

  const handleCreateRegular = async () => {
    if (!name.trim()) {
      setErrorMsg('Please enter an email template name.');
      return;
    }

    let designJson;
    let modeQuery;

    if (selectedEditor === 'plain-text') {
      designJson = buildPlainTextDesign(
        'Hi there,\n\nStart writing your plain-text email message here.',
      );
      modeQuery = 'plain-text';
    } else if (selectedEditor === 'code') {
      designJson = buildCodeEditorDesign(
        '<table width="100%" style="background-color:#FFFFFF;font-family:Arial,sans-serif;">\n  <tr>\n    <td style="padding:24px;">\n      <h1 style="margin:0 0 12px;color:#0F172A;">Hello from MailPulse</h1>\n      <p style="margin:0;color:#475569;">Edit your custom HTML email markup here.</p>\n    </td>\n  </tr>\n</table>',
      );
      modeQuery = 'code';
    } else {
      designJson = getBlueprintDesign(selectedBlueprint);
    }

    try {
      await createAndOpen(
        {
          name: name.trim(),
          subject: subject.trim() || null,
          previewText: previewText.trim() || null,
          status: 'DRAFT',
          designJson,
        },
        modeQuery,
      );
    } catch (err) {
      setErrorMsg(
        getUserFriendlyErrorMessage(err, 'Could not create the email template. Please try again.'),
      );
    }
  };

  if (!canCreate) {
    return (
      <Result
        status="403"
        title="Permission required"
        subTitle="Your current role does not have permission to create email templates."
        extra={
          <Button type="primary" onClick={() => router.push(ROUTES.TEMPLATES)}>
            Back to Templates
          </Button>
        }
      />
    );
  }

  return (
    <Flex vertical gap="large">
      <PageHeader
        title="Create your next email campaign"
        subtitle="Choose how you want to design your email — manually, with guided brand setup, or from an RSS feed."
        extra={
          <Button icon={<ArrowLeftOutlined />} onClick={() => router.push(ROUTES.TEMPLATES)}>
            Back to Templates
          </Button>
        }
      />

      <Card style={{ borderRadius: 12 }}>
        <Steps current={topStepIndex} items={WIZARD_STEPS} responsive />
      </Card>

      {errorMsg ? (
        <Alert type="error" showIcon title={errorMsg} closable onClose={() => setErrorMsg('')} />
      ) : null}

      {/* Screen 1: Main 3 Email Type Choices */}
      {!emailType ? (
        <Row gutter={[20, 20]}>
          {EMAIL_TYPES.map((type) => (
            <Col key={type.key} xs={24} lg={8}>
              <Card
                hoverable
                onClick={() => {
                  setErrorMsg('');
                  setEmailType(type.key);
                  setRegularStep('editor');
                }}
                style={{ borderRadius: 14, height: '100%' }}
                styles={{ body: { padding: 24, height: '100%' } }}
              >
                <Flex vertical justify="space-between" gap="middle" style={{ height: '100%' }}>
                  <Flex vertical gap="middle">
                    <Flex align="center" justify="space-between">
                      <Flex
                        align="center"
                        justify="center"
                        style={{
                          width: 56,
                          height: 56,
                          borderRadius: 14,
                          backgroundColor: type.accentBg,
                        }}
                      >
                        {type.icon}
                      </Flex>
                      <Tag color={type.badgeColor} style={{ margin: 0 }}>
                        {type.badge}
                      </Tag>
                    </Flex>

                    <Flex vertical gap={6}>
                      <Typography.Title level={4} style={{ margin: 0 }}>
                        {type.title}
                      </Typography.Title>
                      <Typography.Text type="secondary">{type.description}</Typography.Text>
                    </Flex>

                    <Flex vertical gap={6}>
                      {type.highlights.map((item) => (
                        <Space key={item} size={8}>
                          <CheckCircleFilled style={{ color: '#4F46E5', fontSize: 12 }} />
                          <Typography.Text style={{ fontSize: 13 }}>{item}</Typography.Text>
                        </Space>
                      ))}
                    </Flex>
                  </Flex>

                  <Button type="primary" block icon={<ArrowRightOutlined />} iconPlacement="end">
                    {type.cta}
                  </Button>
                </Flex>
              </Card>
            </Col>
          ))}
        </Row>
      ) : null}

      {/* Option 1: Regular Email */}
      {emailType === 'regular' && regularStep === 'editor' ? (
        <Flex vertical gap="large">
          <Row gutter={[20, 20]}>
            {REGULAR_EDITORS.map((editor) => {
              const active = selectedEditor === editor.key;
              return (
                <Col key={editor.key} xs={24} md={8}>
                  <Card
                    hoverable
                    onClick={() => setSelectedEditor(editor.key)}
                    style={{
                      borderRadius: 14,
                      height: '100%',
                      borderColor: active ? '#4F46E5' : undefined,
                      borderWidth: active ? 2 : 1,
                    }}
                  >
                    <Flex vertical gap="middle">
                      <Flex align="center" justify="space-between">
                        <Flex
                          align="center"
                          justify="center"
                          style={{
                            width: 48,
                            height: 48,
                            borderRadius: 12,
                            backgroundColor: editor.accentBg,
                          }}
                        >
                          {editor.icon}
                        </Flex>
                        {active ? <CheckCircleFilled style={{ color: '#4F46E5', fontSize: 18 }} /> : null}
                      </Flex>
                      <Flex vertical gap={4}>
                        <Typography.Title level={5} style={{ margin: 0 }}>
                          {editor.title}
                        </Typography.Title>
                        <Typography.Text type="secondary" style={{ fontSize: 13 }}>
                          {editor.audience}
                        </Typography.Text>
                      </Flex>
                      <Flex vertical gap={4}>
                        {editor.features.map((feat) => (
                          <Typography.Text key={feat} style={{ fontSize: 12 }} type="secondary">
                            • {feat}
                          </Typography.Text>
                        ))}
                      </Flex>
                    </Flex>
                  </Card>
                </Col>
              );
            })}
          </Row>

          <Flex align="center" justify="space-between">
            <Button icon={<ArrowLeftOutlined />} onClick={() => setEmailType(null)}>
              Back
            </Button>
            <Button
              type="primary"
              icon={<ArrowRightOutlined />}
              iconPlacement="end"
              onClick={() => setRegularStep('details')}
            >
              Continue
            </Button>
          </Flex>
        </Flex>
      ) : null}

      {emailType === 'regular' && regularStep === 'details' ? (
        <Flex vertical gap="large">
          <Card style={{ borderRadius: 14 }}>
            <Form layout="vertical">
              <Typography.Title level={4} style={{ marginTop: 0 }}>
                {selectedEditor === 'drag-drop'
                  ? 'Name your email & pick a starter layout'
                  : selectedEditor === 'plain-text'
                    ? 'Name your plain-text email'
                    : 'Name your HTML code email'}
              </Typography.Title>
              <Row gutter={[16, 0]}>
                <Col xs={24} md={10}>
                  <Form.Item label="Template Name" required>
                    <Input
                      maxLength={150}
                      value={name}
                      placeholder="e.g., Monthly Newsletter"
                      onChange={(e) => setName(e.target.value)}
                    />
                  </Form.Item>
                </Col>
                <Col xs={24} md={7}>
                  <Form.Item label="Subject Line">
                    <Input
                      maxLength={255}
                      value={subject}
                      placeholder="Optional subject"
                      onChange={(e) => setSubject(e.target.value)}
                    />
                  </Form.Item>
                </Col>
                <Col xs={24} md={7}>
                  <Form.Item label="Preview Text">
                    <Input
                      maxLength={255}
                      value={previewText}
                      placeholder="Optional inbox snippet"
                      onChange={(e) => setPreviewText(e.target.value)}
                    />
                  </Form.Item>
                </Col>
              </Row>
            </Form>

            {selectedEditor === 'drag-drop' ? (
              <Flex vertical gap="middle" style={{ paddingTop: 8 }}>
                <Typography.Text strong>Starter Layout</Typography.Text>
                <Row gutter={[12, 12]}>
                  {STARTER_BLUEPRINTS.map((bp) => {
                    const active = selectedBlueprint === bp.key;
                    return (
                      <Col key={bp.key} xs={24} sm={12} md={8} lg={6}>
                        <Card
                          size="small"
                          hoverable
                          onClick={() => setSelectedBlueprint(bp.key)}
                          cover={<TemplateThumbnailPreview blueprintKey={bp.key} compact />}
                          style={{
                            borderRadius: 10,
                            overflow: 'hidden',
                            borderColor: active ? '#4F46E5' : undefined,
                            borderWidth: active ? 2 : 1,
                            height: '100%',
                          }}
                          styles={{ body: { padding: 10 } }}
                        >
                          <Flex align="center" justify="space-between">
                            <Typography.Text strong ellipsis style={{ fontSize: 13 }}>
                              {bp.title}
                            </Typography.Text>
                            {active ? <CheckCircleFilled style={{ color: '#4F46E5' }} /> : null}
                          </Flex>
                        </Card>
                      </Col>
                    );
                  })}
                </Row>
              </Flex>
            ) : null}
          </Card>

          <Flex align="center" justify="space-between">
            <Button icon={<ArrowLeftOutlined />} onClick={() => setRegularStep('editor')}>
              Back
            </Button>
            <Button
              type="primary"
              loading={createMutation.isPending}
              icon={<ArrowRightOutlined />}
              iconPlacement="end"
              onClick={handleCreateRegular}
            >
              Create & Open Editor
            </Button>
          </Flex>
        </Flex>
      ) : null}

      {/* Option 2: Smart Design Email */}
      {emailType === 'smart' ? (
        <SmartDesignWizard
          isSubmitting={createMutation.isPending}
          onBackToTypes={() => setEmailType(null)}
          onCreateFromDesign={(payload) => createAndOpen(payload)}
        />
      ) : null}

      {/* Option 3: RSS Email */}
      {emailType === 'rss' ? (
        <RssEmailWizard
          isSubmitting={createMutation.isPending}
          onBackToTypes={() => setEmailType(null)}
          onCreateFromDesign={(payload) => createAndOpen(payload)}
        />
      ) : null}
    </Flex>
  );
}
