'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Alert,
  Button,
  Card,
  Col,
  Divider,
  Form,
  Input,
  InputNumber,
  Row,
  Segmented,
  Select,
  Space,
  Spin,
  Tabs,
  Tag,
  Typography,
  message,
} from 'antd';
import {
  ArrowDownOutlined,
  ArrowLeftOutlined,
  ArrowUpOutlined,
  BarChartOutlined,
  DeleteOutlined,
  DesktopOutlined,
  EyeInvisibleOutlined,
  MobileOutlined,
  PlayCircleOutlined,
  PlusOutlined,
  SaveOutlined,
  TabletOutlined,
} from '@ant-design/icons';
import { ROUTES } from '@/constants/routes';
import { useForms } from '@/hooks/useForms';
import {
  useCreateLandingPage,
  useLandingPageDetail,
  usePublishLandingPage,
  useUnpublishLandingPage,
  useUpdateLandingPage,
} from '@/hooks/useLandingPages';
import { LandingPageStatusTag } from './LandingPagesDashboard';
import PublicLandingPageRenderer from './PublicLandingPageRenderer';

const { Title, Text } = Typography;

const SECTION_TYPES = [
  { value: 'HERO', label: 'Hero Banner' },
  { value: 'TEXT', label: 'Heading & Text' },
  { value: 'IMAGE', label: 'Image' },
  { value: 'CTA', label: 'Call to Action' },
  { value: 'SIGNUP_FORM', label: 'Signup Form' },
  { value: 'FEATURES', label: 'Features Grid' },
  { value: 'TESTIMONIALS', label: 'Testimonials' },
  { value: 'FOOTER', label: 'Footer' },
];

function slugify(str) {
  return String(str || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

function makeDefaultSection(type) {
  const id = `${type.toLowerCase()}_${Math.random().toString(36).slice(2, 7)}`;
  const defaults = {
    HERO: { heading: 'Grow your audience with MailPulse', subheading: 'Reach verified subscribers with permission-first email marketing.', buttonLabel: 'Get Started', buttonUrl: '' },
    TEXT: { heading: 'Why marketers choose us', body: 'Write clear, helpful copy explaining the value of your offer.' },
    IMAGE: { imageUrl: '', imageAlt: 'Campaign preview' },
    CTA: { heading: 'Ready to launch?', subheading: 'Subscribe below to receive exclusive updates.', buttonLabel: 'Join Now', buttonUrl: '' },
    SIGNUP_FORM: { formSlug: '' },
    FEATURES: { heading: 'Key Features', items: [{ title: 'Fast Setup', description: 'Launch in minutes.' }, { title: 'Verified Lists', description: 'Protect sender reputation.' }, { title: 'Consent First', description: 'GDPR & DPDP ready.' }] },
    TESTIMONIALS: { heading: 'What customers say', items: [{ description: 'Best deliverability platform we have used.', author: 'Priya S.', role: 'Marketing Lead' }] },
    FOOTER: { copyright: '© 2026 MailPulse. All rights reserved.' },
  };
  return {
    id,
    type,
    style: { backgroundColor: '#FFFFFF', textAlign: type === 'HERO' || type === 'CTA' || type === 'FOOTER' ? 'center' : 'left', paddingY: 40 },
    content: defaults[type] || {},
  };
}

export default function LandingPageBuilder({ pageId = null }) {
  const router = useRouter();
  const isNew = !pageId;

  const detailQuery = useLandingPageDetail(pageId, { enabled: !isNew });
  const formsQuery = useForms({ page: 1, limit: 100 });
  const createMutation = useCreateLandingPage();
  const updateMutation = useUpdateLandingPage();
  const publishMutation = usePublishLandingPage();
  const unpublishMutation = useUnpublishLandingPage();

  const [name, setName] = useState('');
  const [publicSlug, setPublicSlug] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);
  const [sectionsConfig, setSectionsConfig] = useState([makeDefaultSection('HERO'), makeDefaultSection('FOOTER')]);
  const [pageSettings, setPageSettings] = useState({ backgroundColor: '#F8FAFC', primaryColor: '#4F46E5', maxWidth: 1080 });
  const [seoTitle, setSeoTitle] = useState('');
  const [seoDescription, setSeoDescription] = useState('');
  const [socialTitle, setSocialTitle] = useState('');
  const [socialImageUrl, setSocialImageUrl] = useState('');
  const [canonicalUrl, setCanonicalUrl] = useState('');
  const [newSectionType, setNewSectionType] = useState('TEXT');
  const [previewViewport, setPreviewViewport] = useState('desktop');

  const existing = detailQuery.data;
  const status = existing?.status || 'DRAFT';
  const isArchived = !isNew && status === 'ARCHIVED';
  const formsList = formsQuery.data?.items || [];

  useEffect(() => {
    if (existing) {
      setName(existing.name || '');
      setPublicSlug(existing.publicSlug || '');
      setSlugTouched(true);
      setSectionsConfig(Array.isArray(existing.sectionsConfig) ? existing.sectionsConfig : []);
      setPageSettings(existing.pageSettings || { backgroundColor: '#F8FAFC', primaryColor: '#4F46E5', maxWidth: 1080 });
      setSeoTitle(existing.seoTitle || '');
      setSeoDescription(existing.seoDescription || '');
      setSocialTitle(existing.socialTitle || '');
      setSocialImageUrl(existing.socialImageUrl || '');
      setCanonicalUrl(existing.canonicalUrl || '');
    }
  }, [existing]);

  const addSection = () => setSectionsConfig((prev) => [...prev, makeDefaultSection(newSectionType)]);
  const updateSection = (idx, patch) =>
    setSectionsConfig((prev) => prev.map((s, i) => (i === idx ? { ...s, ...patch } : s)));
  const updateSectionContent = (idx, patch) =>
    setSectionsConfig((prev) => prev.map((s, i) => (i === idx ? { ...s, content: { ...(s.content || {}), ...patch } } : s)));
  const updateSectionStyle = (idx, patch) =>
    setSectionsConfig((prev) => prev.map((s, i) => (i === idx ? { ...s, style: { ...(s.style || {}), ...patch } } : s)));
  const removeSection = (idx) => setSectionsConfig((prev) => prev.filter((_, i) => i !== idx));
  const moveSection = (idx, delta) => {
    const nextIdx = idx + delta;
    if (nextIdx < 0 || nextIdx >= sectionsConfig.length) return;
    setSectionsConfig((prev) => {
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(nextIdx, 0, item);
      return copy;
    });
  };

  const buildPayload = () => ({
    name: name.trim(),
    publicSlug: publicSlug.trim().toLowerCase(),
    sectionsConfig,
    pageSettings,
    seoTitle: seoTitle.trim() || null,
    seoDescription: seoDescription.trim() || null,
    socialTitle: socialTitle.trim() || null,
    socialImageUrl: socialImageUrl.trim() || null,
    canonicalUrl: canonicalUrl.trim() || null,
  });

  const handleSave = async () => {
    if (!name.trim() || !publicSlug.trim()) {
      message.error('Page name and slug are required.');
      return;
    }
    try {
      const payload = buildPayload();
      if (isNew) {
        const created = await createMutation.mutateAsync(payload);
        message.success('Landing page draft created.');
        router.replace(ROUTES.LANDING_PAGE_DETAIL(created.id));
      } else {
        await updateMutation.mutateAsync({ id: pageId, payload: { ...payload, expectedVersion: existing?.version } });
        message.success('Landing page saved.');
      }
    } catch (err) {
      message.error(err?.response?.data?.message || err?.message || 'Could not save landing page.');
    }
  };

  if (!isNew && detailQuery.isLoading) {
    return <div style={{ padding: 80, textAlign: 'center' }}><Spin size="large" /></div>;
  }

  if (!isNew && detailQuery.isError) {
    return (
      <Alert
        type="error"
        showIcon
        title="Unable to load landing page"
        description={detailQuery.error?.response?.data?.message || detailQuery.error?.message}
        action={<Button onClick={() => router.push(ROUTES.LANDING_PAGES)}>Back</Button>}
      />
    );
  }

  const previewFormsMap = Object.fromEntries(formsList.map((f) => [f.publicSlug, f]));
  const viewportWidth = previewViewport === 'mobile' ? 390 : previewViewport === 'tablet' ? 768 : '100%';

  return (
    <Space orientation="vertical" size={16} style={{ width: '100%' }}>
      <Row justify="space-between" align="middle" gutter={[12, 12]}>
        <Col>
          <Space align="center">
            <Button icon={<ArrowLeftOutlined />} onClick={() => router.push(ROUTES.LANDING_PAGES)}>Back</Button>
            <Title level={4} style={{ margin: 0 }}>{isNew ? 'Create Landing Page' : name || 'Landing Page Builder'}</Title>
            {!isNew ? <LandingPageStatusTag status={status} /> : <Tag>Draft</Tag>}
          </Space>
        </Col>
        <Col>
          <Space wrap>
            {!isNew ? (
              <Button icon={<BarChartOutlined />} onClick={() => router.push(ROUTES.LANDING_PAGE_ANALYTICS(pageId))}>
                Analytics
              </Button>
            ) : null}
            {!isArchived ? (
              <Button icon={<SaveOutlined />} loading={createMutation.isPending || updateMutation.isPending} onClick={handleSave}>
                Save Draft
              </Button>
            ) : null}
            {!isNew && status !== 'PUBLISHED' && status !== 'ARCHIVED' ? (
              <Button
                type="primary"
                icon={<PlayCircleOutlined />}
                loading={publishMutation.isPending}
                onClick={async () => {
                  try {
                    await publishMutation.mutateAsync(pageId);
                    message.success('Landing page published!');
                  } catch (err) {
                    message.error(err?.response?.data?.message || err?.message || 'Publish failed.');
                  }
                }}
              >
                Publish
              </Button>
            ) : null}
            {!isNew && status === 'PUBLISHED' ? (
              <Button
                icon={<EyeInvisibleOutlined />}
                loading={unpublishMutation.isPending}
                onClick={async () => {
                  await unpublishMutation.mutateAsync(pageId);
                  message.success('Landing page unpublished.');
                }}
              >
                Unpublish
              </Button>
            ) : null}
          </Space>
        </Col>
      </Row>

      <Card>
        <Tabs
          items={[
            {
              key: 'builder',
              label: 'Page Sections',
              children: (
                <Row gutter={[20, 20]}>
                  <Col xs={24} lg={9}>
                    <Form layout="vertical" disabled={isArchived}>
                      <Card size="small" title="Page Settings" style={{ marginBottom: 16 }}>
                        <Form.Item label="Page Name" required>
                          <Input
                            value={name}
                            onChange={(e) => {
                              setName(e.target.value);
                              if (isNew && !slugTouched) setPublicSlug(slugify(e.target.value));
                            }}
                          />
                        </Form.Item>
                        <Form.Item label="Public Slug" required extra={publicSlug ? `Public URL: /p/${publicSlug}` : ''}>
                          <Input
                            value={publicSlug}
                            onChange={(e) => {
                              setSlugTouched(true);
                              setPublicSlug(slugify(e.target.value));
                            }}
                          />
                        </Form.Item>
                        <Row gutter={12}>
                          <Col span={12}>
                            <Form.Item label="Primary Color">
                              <Input value={pageSettings.primaryColor} onChange={(e) => setPageSettings((p) => ({ ...p, primaryColor: e.target.value }))} />
                            </Form.Item>
                          </Col>
                          <Col span={12}>
                            <Form.Item label="Page Background">
                              <Input value={pageSettings.backgroundColor} onChange={(e) => setPageSettings((p) => ({ ...p, backgroundColor: e.target.value }))} />
                            </Form.Item>
                          </Col>
                        </Row>
                      </Card>

                      <Card size="small" title="SEO & Social Metadata">
                        <Form.Item label="SEO Title">
                          <Input value={seoTitle} onChange={(e) => setSeoTitle(e.target.value)} />
                        </Form.Item>
                        <Form.Item label="SEO Description">
                          <Input.TextArea rows={2} value={seoDescription} onChange={(e) => setSeoDescription(e.target.value)} />
                        </Form.Item>
                        <Form.Item label="Social Sharing Title">
                          <Input value={socialTitle} onChange={(e) => setSocialTitle(e.target.value)} />
                        </Form.Item>
                        <Form.Item label="Social Image URL (https://)">
                          <Input value={socialImageUrl} onChange={(e) => setSocialImageUrl(e.target.value)} />
                        </Form.Item>
                        <Form.Item label="Canonical URL (https://)">
                          <Input value={canonicalUrl} onChange={(e) => setCanonicalUrl(e.target.value)} />
                        </Form.Item>
                      </Card>
                    </Form>
                  </Col>

                  <Col xs={24} lg={15}>
                    <Card
                      size="small"
                      title="Sections"
                      extra={
                        !isArchived ? (
                          <Space>
                            <Select size="small" style={{ width: 150 }} value={newSectionType} onChange={setNewSectionType} options={SECTION_TYPES} />
                            <Button size="small" type="primary" icon={<PlusOutlined />} onClick={addSection}>Add Section</Button>
                          </Space>
                        ) : null
                      }
                    >
                      <Space orientation="vertical" size={12} style={{ width: '100%' }}>
                        {sectionsConfig.map((sec, idx) => (
                          <Card
                            key={sec.id}
                            size="small"
                            title={<Tag color="blue">{sec.type}</Tag>}
                            extra={
                              !isArchived ? (
                                <Space size={4}>
                                  <Button size="small" icon={<ArrowUpOutlined />} disabled={idx === 0} onClick={() => moveSection(idx, -1)} />
                                  <Button size="small" icon={<ArrowDownOutlined />} disabled={idx === sectionsConfig.length - 1} onClick={() => moveSection(idx, 1)} />
                                  <Button size="small" danger icon={<DeleteOutlined />} onClick={() => removeSection(idx)} />
                                </Space>
                              ) : null
                            }
                          >
                            <Row gutter={[12, 8]}>
                              {['HERO', 'TEXT', 'CTA', 'FEATURES', 'TESTIMONIALS'].includes(sec.type) ? (
                                <Col span={24}>
                                  <Text type="secondary" style={{ fontSize: 12 }}>Heading</Text>
                                  <Input size="small" disabled={isArchived} value={sec.content?.heading || ''} onChange={(e) => updateSectionContent(idx, { heading: e.target.value })} />
                                </Col>
                              ) : null}
                              {['HERO', 'CTA'].includes(sec.type) ? (
                                <Col span={24}>
                                  <Text type="secondary" style={{ fontSize: 12 }}>Subheading</Text>
                                  <Input size="small" disabled={isArchived} value={sec.content?.subheading || ''} onChange={(e) => updateSectionContent(idx, { subheading: e.target.value })} />
                                </Col>
                              ) : null}
                              {sec.type === 'TEXT' ? (
                                <Col span={24}>
                                  <Text type="secondary" style={{ fontSize: 12 }}>Body Text</Text>
                                  <Input.TextArea size="small" rows={3} disabled={isArchived} value={sec.content?.body || ''} onChange={(e) => updateSectionContent(idx, { body: e.target.value })} />
                                </Col>
                              ) : null}
                              {['HERO', 'CTA'].includes(sec.type) ? (
                                <>
                                  <Col span={12}>
                                    <Text type="secondary" style={{ fontSize: 12 }}>Button Label</Text>
                                    <Input size="small" disabled={isArchived} value={sec.content?.buttonLabel || ''} onChange={(e) => updateSectionContent(idx, { buttonLabel: e.target.value })} />
                                  </Col>
                                  <Col span={12}>
                                    <Text type="secondary" style={{ fontSize: 12 }}>Button URL (https://)</Text>
                                    <Input size="small" disabled={isArchived} value={sec.content?.buttonUrl || ''} onChange={(e) => updateSectionContent(idx, { buttonUrl: e.target.value })} />
                                  </Col>
                                </>
                              ) : null}
                              {sec.type === 'IMAGE' ? (
                                <>
                                  <Col span={14}>
                                    <Text type="secondary" style={{ fontSize: 12 }}>Image URL (https://)</Text>
                                    <Input size="small" disabled={isArchived} value={sec.content?.imageUrl || ''} onChange={(e) => updateSectionContent(idx, { imageUrl: e.target.value })} />
                                  </Col>
                                  <Col span={10}>
                                    <Text type="secondary" style={{ fontSize: 12 }}>Alt Text</Text>
                                    <Input size="small" disabled={isArchived} value={sec.content?.imageAlt || ''} onChange={(e) => updateSectionContent(idx, { imageAlt: e.target.value })} />
                                  </Col>
                                </>
                              ) : null}
                              {sec.type === 'SIGNUP_FORM' ? (
                                <Col span={24}>
                                  <Text type="secondary" style={{ fontSize: 12 }}>Select Signup Form</Text>
                                  <Select
                                    size="small"
                                    style={{ width: '100%' }}
                                    disabled={isArchived}
                                    placeholder="Select an organization signup form"
                                    value={sec.content?.formSlug || undefined}
                                    onChange={(val) => updateSectionContent(idx, { formSlug: val })}
                                    options={formsList.map((f) => ({ value: f.publicSlug, label: `${f.name} (${f.status})` }))}
                                  />
                                </Col>
                              ) : null}
                              {sec.type === 'FOOTER' ? (
                                <Col span={24}>
                                  <Text type="secondary" style={{ fontSize: 12 }}>Copyright Text</Text>
                                  <Input size="small" disabled={isArchived} value={sec.content?.copyright || ''} onChange={(e) => updateSectionContent(idx, { copyright: e.target.value })} />
                                </Col>
                              ) : null}
                              <Col span={8}>
                                <Text type="secondary" style={{ fontSize: 12 }}>Background</Text>
                                <Input size="small" disabled={isArchived} value={sec.style?.backgroundColor || '#FFFFFF'} onChange={(e) => updateSectionStyle(idx, { backgroundColor: e.target.value })} />
                              </Col>
                              <Col span={8}>
                                <Text type="secondary" style={{ fontSize: 12 }}>Align</Text>
                                <Select
                                  size="small"
                                  style={{ width: '100%' }}
                                  disabled={isArchived}
                                  value={sec.style?.textAlign || 'left'}
                                  onChange={(val) => updateSectionStyle(idx, { textAlign: val })}
                                  options={[
                                    { value: 'left', label: 'Left' },
                                    { value: 'center', label: 'Center' },
                                    { value: 'right', label: 'Right' },
                                  ]}
                                />
                              </Col>
                              <Col span={8}>
                                <Text type="secondary" style={{ fontSize: 12 }}>Padding Y (px)</Text>
                                <InputNumber
                                  size="small"
                                  min={8}
                                  max={160}
                                  style={{ width: '100%' }}
                                  disabled={isArchived}
                                  value={sec.style?.paddingY ?? 40}
                                  onChange={(val) => updateSectionStyle(idx, { paddingY: val ?? 40 })}
                                />
                              </Col>
                            </Row>
                          </Card>
                        ))}
                      </Space>
                    </Card>
                  </Col>
                </Row>
              ),
            },
            {
              key: 'preview',
              label: 'Responsive Preview',
              children: (
                <Space orientation="vertical" size={16} style={{ width: '100%', alignItems: 'center' }}>
                  <Segmented
                    value={previewViewport}
                    onChange={setPreviewViewport}
                    options={[
                      { value: 'desktop', label: 'Desktop', icon: <DesktopOutlined /> },
                      { value: 'tablet', label: 'Tablet', icon: <TabletOutlined /> },
                      { value: 'mobile', label: 'Mobile', icon: <MobileOutlined /> },
                    ]}
                  />
                  <Divider style={{ margin: 0 }} />
                  <div
                    style={{
                      width: viewportWidth,
                      maxWidth: '100%',
                      border: '1px solid #E2E8F0',
                      borderRadius: 12,
                      overflow: 'hidden',
                    }}
                  >
                    <PublicLandingPageRenderer
                      pageConfig={{ sectionsConfig, pageSettings }}
                      embeddedForms={previewFormsMap}
                      previewMode
                    />
                  </div>
                </Space>
              ),
            },
          ]}
        />
      </Card>
    </Space>
  );
}
