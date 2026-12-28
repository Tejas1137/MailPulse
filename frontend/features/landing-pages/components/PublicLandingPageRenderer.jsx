'use client';

import { useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Col,
  Empty,
  Row,
  Space,
  Typography,
} from 'antd';
import { submitPublicForm } from '@/services/api/formService';
import PublicFormRenderer from '@/features/forms/components/PublicFormRenderer';

const { Title, Paragraph, Text } = Typography;

function EmbeddedFormBlock({ formConfig, previewMode }) {
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

  if (!formConfig) {
    return (
      <Alert
        type="info"
        showIcon
        title={previewMode ? 'Signup Form Placeholder' : 'Form Unavailable'}
        description={
          previewMode
            ? 'Select a published signup form in the section settings to render it here.'
            : 'The embedded form is not currently published.'
        }
      />
    );
  }

  const handleSubmit = async (payload) => {
    setSubmitting(true);
    setError('');
    try {
      const res = await submitPublicForm(formConfig.publicSlug, payload);
      setResult(res);
      if (res?.redirectUrl && typeof window !== 'undefined') {
        setTimeout(() => {
          window.location.href = res.redirectUrl;
        }, 1200);
      }
    } catch (err) {
      setError(err?.response?.data?.message || err?.message || 'Could not submit form.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <PublicFormRenderer
      formConfig={formConfig}
      previewMode={previewMode}
      onSubmit={handleSubmit}
      submitting={submitting}
      submitResult={result}
      submitError={error}
    />
  );
}

/**
 * Shared safe section-based renderer used by both LandingPageBuilder preview
 * (desktop / tablet / mobile) and the public hosted `/p/[slug]` route.
 * Renders zero arbitrary HTML and zero executable JavaScript.
 */
export default function PublicLandingPageRenderer({
  pageConfig,
  embeddedForms = {},
  previewMode = false,
}) {
  if (!pageConfig) return null;

  const sections = Array.isArray(pageConfig.sectionsConfig) ? pageConfig.sectionsConfig : [];
  const settings = pageConfig.pageSettings || {};
  const primaryColor = settings.primaryColor || '#4F46E5';
  const pageBg = settings.backgroundColor || '#F8FAFC';
  const maxWidth = typeof settings.maxWidth === 'number' ? settings.maxWidth : 1080;

  return (
    <div style={{ backgroundColor: pageBg, minHeight: previewMode ? 480 : '100vh', width: '100%' }}>
      {sections.length === 0 ? (
        <div style={{ padding: 64 }}>
          <Empty description="No sections added to this landing page yet." />
        </div>
      ) : (
        sections.map((section) => {
          const st = section.style || {};
          const content = section.content || {};
          const align = st.textAlign || 'left';
          const padY = typeof st.paddingY === 'number' ? st.paddingY : 40;
          const bg = st.backgroundColor || '#FFFFFF';

          return (
            <section
              key={section.id}
              style={{
                backgroundColor: bg,
                padding: `${padY}px 20px`,
                textAlign: align,
                width: '100%',
              }}
            >
              <div style={{ maxWidth, margin: '0 auto' }}>
                {section.type === 'HERO' ? (
                  <Space orientation="vertical" size={16} style={{ width: '100%' }}>
                    <Title level={1} style={{ margin: 0 }}>
                      {content.heading || 'Hero Headline'}
                    </Title>
                    {content.subheading ? (
                      <Paragraph type="secondary" style={{ fontSize: 18, margin: 0 }}>
                        {content.subheading}
                      </Paragraph>
                    ) : null}
                    {content.buttonLabel ? (
                      <Button
                        type="primary"
                        size="large"
                        href={previewMode ? undefined : content.buttonUrl || undefined}
                        style={{ backgroundColor: primaryColor, borderColor: primaryColor }}
                      >
                        {content.buttonLabel}
                      </Button>
                    ) : null}
                  </Space>
                ) : section.type === 'TEXT' ? (
                  <Space orientation="vertical" size={10} style={{ width: '100%' }}>
                    {content.heading ? <Title level={2} style={{ margin: 0 }}>{content.heading}</Title> : null}
                    {content.body ? (
                      <Paragraph style={{ fontSize: 15, margin: 0, whiteSpace: 'pre-line' }}>
                        {content.body}
                      </Paragraph>
                    ) : null}
                  </Space>
                ) : section.type === 'IMAGE' ? (
                  content.imageUrl ? (
                    <img
                      src={content.imageUrl}
                      alt={content.imageAlt || 'Landing page visual'}
                      style={{ maxWidth: '100%', borderRadius: 12, display: 'inline-block' }}
                    />
                  ) : (
                    <Empty description="Add an https:// image URL in section settings" />
                  )
                ) : section.type === 'CTA' ? (
                  <Card size="small" style={{ backgroundColor: 'transparent', borderColor: '#E2E8F0' }}>
                    <Space orientation="vertical" size={12} style={{ width: '100%' }}>
                      <Title level={3} style={{ margin: 0 }}>
                        {content.heading || 'Ready to get started?'}
                      </Title>
                      {content.subheading ? (
                        <Paragraph type="secondary" style={{ margin: 0 }}>
                          {content.subheading}
                        </Paragraph>
                      ) : null}
                      {content.buttonLabel ? (
                        <Button
                          type="primary"
                          size="large"
                          href={previewMode ? undefined : content.buttonUrl || undefined}
                          style={{ backgroundColor: primaryColor, borderColor: primaryColor }}
                        >
                          {content.buttonLabel}
                        </Button>
                      ) : null}
                    </Space>
                  </Card>
                ) : section.type === 'SIGNUP_FORM' ? (
                  <EmbeddedFormBlock
                    formConfig={content.formSlug ? embeddedForms[content.formSlug] : null}
                    previewMode={previewMode}
                  />
                ) : section.type === 'FEATURES' ? (
                  <Space orientation="vertical" size={20} style={{ width: '100%' }}>
                    {content.heading ? <Title level={2} style={{ margin: 0 }}>{content.heading}</Title> : null}
                    <Row gutter={[16, 16]}>
                      {(content.items || []).map((item, i) => (
                        <Col xs={24} md={8} key={i}>
                          <Card size="small" style={{ height: '100%', textAlign: 'left' }}>
                            <Title level={5} style={{ marginTop: 0 }}>{item.title || 'Feature'}</Title>
                            <Paragraph type="secondary" style={{ marginBottom: 0 }}>
                              {item.description || ''}
                            </Paragraph>
                          </Card>
                        </Col>
                      ))}
                    </Row>
                  </Space>
                ) : section.type === 'TESTIMONIALS' ? (
                  <Space orientation="vertical" size={20} style={{ width: '100%' }}>
                    {content.heading ? <Title level={2} style={{ margin: 0 }}>{content.heading}</Title> : null}
                    <Row gutter={[16, 16]}>
                      {(content.items || []).map((item, i) => (
                        <Col xs={24} md={12} key={i}>
                          <Card size="small" style={{ height: '100%', textAlign: 'left' }}>
                            <Paragraph italic style={{ marginBottom: 8 }}>
                              &ldquo;{item.description || ''}&rdquo;
                            </Paragraph>
                            <Text strong>{item.author || ''}</Text>
                            {item.role ? <Text type="secondary"> — {item.role}</Text> : null}
                          </Card>
                        </Col>
                      ))}
                    </Row>
                  </Space>
                ) : section.type === 'FOOTER' ? (
                  <Text type="secondary">
                    {content.copyright || '© MailPulse. All rights reserved.'}
                  </Text>
                ) : null}
              </div>
            </section>
          );
        })
      )}
    </div>
  );
}
