'use client';

import { useMemo, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Col,
  ColorPicker,
  Flex,
  Form,
  Input,
  Row,
  Select,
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
  MailOutlined,
} from '@ant-design/icons';
import { normalizeHexColor } from '../utils/designHelpers';
import { buildSmartDesignAlternatives } from '../utils/templateModes';

const PURPOSE_OPTIONS = [
  {
    key: 'welcome',
    title: 'Welcome Email',
    description: 'Greet new subscribers and introduce your brand warmly.',
    defaultSubject: 'Welcome to our community',
    defaultHeadline: 'Glad you are here',
    defaultBody:
      'Thank you for joining us. Here is a quick look at what you can expect and how to get started right away.',
    defaultCta: 'Get Started',
  },
  {
    key: 'newsletter',
    title: 'Newsletter Updates',
    description: 'Share curated stories, tips, and product highlights.',
    defaultSubject: 'Your latest updates & insights',
    defaultHeadline: 'This month in review',
    defaultBody:
      'Catch up on the newest highlights, helpful guides, and upcoming milestones from our team.',
    defaultCta: 'Read More',
  },
  {
    key: 'promotional',
    title: 'Promotional Email',
    description: 'Drive action around a limited-time offer or launch.',
    defaultSubject: 'A special offer just for you',
    defaultHeadline: 'Save on your next plan',
    defaultBody:
      'Take advantage of this limited-time promotion designed to help your team accomplish more.',
    defaultCta: 'Claim Offer',
  },
];

const BRAND_STYLE_OPTIONS = [
  { label: 'Modern & Minimal', value: 'modern' },
  { label: 'Bold & Energetic', value: 'bold' },
  { label: 'Classic & Editorial', value: 'classic' },
  { label: 'Warm & Friendly', value: 'warm' },
];

const STEP_ITEMS = [
  { title: 'Purpose' },
  { title: 'Business' },
  { title: 'Brand' },
  { title: 'Content' },
  { title: 'Design' },
];

function MiniSmartPreview({ alt }) {
  const isBold = alt.key === 'bold-hero';
  const isAccent = alt.key === 'modern-accent';
  return (
    <Flex
      vertical
      style={{
        backgroundColor: '#FFFFFF',
        borderRadius: 8,
        overflow: 'hidden',
        border: '1px solid #E2E8F0',
        boxShadow: '0 2px 8px rgba(15, 23, 42, 0.06)',
      }}
    >
      <Flex
        vertical
        align="center"
        gap={6}
        style={{
          padding: '14px 12px',
          backgroundColor: isBold ? alt.secondaryColor : isAccent ? alt.primaryColor : '#FFFFFF',
          borderBottom: !isBold && !isAccent ? '1px solid #E2E8F0' : 'none',
        }}
      >
        <div
          style={{
            width: '48%',
            height: 6,
            borderRadius: 3,
            backgroundColor: isBold || isAccent ? '#FFFFFF' : alt.secondaryColor,
          }}
        />
        {isBold ? (
          <div
            style={{
              width: '40%',
              height: 14,
              borderRadius: 4,
              backgroundColor: alt.primaryColor,
            }}
          />
        ) : null}
      </Flex>
      <Flex vertical align={isBold || isAccent ? 'center' : 'flex-start'} gap={6} style={{ padding: '14px 14px' }}>
        <div style={{ width: '75%', height: 9, borderRadius: 3, backgroundColor: alt.secondaryColor }} />
        <div style={{ width: '96%', height: 5, borderRadius: 3, backgroundColor: '#CBD5E1' }} />
        <div style={{ width: '82%', height: 5, borderRadius: 3, backgroundColor: '#CBD5E1' }} />
        {!isBold ? (
          <div
            style={{
              width: '42%',
              height: 14,
              borderRadius: 4,
              backgroundColor: isAccent ? alt.secondaryColor : alt.primaryColor,
              marginTop: 4,
            }}
          />
        ) : null}
      </Flex>
    </Flex>
  );
}

export default function SmartDesignWizard({ isSubmitting, onBackToTypes, onCreateFromDesign }) {
  const [step, setStep] = useState(0);
  const [purpose, setPurpose] = useState('welcome');
  const [businessName, setBusinessName] = useState('');
  const [websiteUrl, setWebsiteUrl] = useState('');
  const [businessDescription, setBusinessDescription] = useState('');
  const [industry, setIndustry] = useState('');
  const [logoUrl, setLogoUrl] = useState('');
  const [heroImageUrl, setHeroImageUrl] = useState('');
  const [primaryColor, setPrimaryColor] = useState('#4F46E5');
  const [secondaryColor, setSecondaryColor] = useState('#0F172A');
  const [brandStyle, setBrandStyle] = useState('modern');

  const [subject, setSubject] = useState(PURPOSE_OPTIONS[0].defaultSubject);
  const [headline, setHeadline] = useState(PURPOSE_OPTIONS[0].defaultHeadline);
  const [body, setBody] = useState(PURPOSE_OPTIONS[0].defaultBody);
  const [ctaText, setCtaText] = useState(PURPOSE_OPTIONS[0].defaultCta);
  const [ctaUrl, setCtaUrl] = useState('https://example.com');
  const [selectedDesignKey, setSelectedDesignKey] = useState('classic');
  const [errorMsg, setErrorMsg] = useState('');

  const handleSelectPurpose = (key) => {
    setPurpose(key);
    const preset = PURPOSE_OPTIONS.find((item) => item.key === key);
    if (preset) {
      setSubject(preset.defaultSubject);
      setHeadline(preset.defaultHeadline);
      setBody(preset.defaultBody);
      setCtaText(preset.defaultCta);
    }
  };

  const alternatives = useMemo(
    () =>
      buildSmartDesignAlternatives({
        businessName: businessName.trim() || 'Your Brand',
        primaryColor,
        secondaryColor,
        logoUrl,
        heroImageUrl,
        headline: headline.trim() || 'Your Headline',
        body: body.trim() || 'Your email message.',
        ctaText: ctaText.trim() || 'Learn More',
        ctaUrl: ctaUrl.trim() || 'https://example.com',
      }),
    [businessName, primaryColor, secondaryColor, logoUrl, heroImageUrl, headline, body, ctaText, ctaUrl],
  );

  const handleNext = () => {
    setErrorMsg('');
    if (step === 1 && !businessName.trim()) {
      setErrorMsg('Please enter your business name to continue.');
      return;
    }
    if (step === 3 && (!headline.trim() || !body.trim())) {
      setErrorMsg('Please enter both a headline and email body.');
      return;
    }
    setStep((s) => Math.min(4, s + 1));
  };

  const handleSubmit = async () => {
    setErrorMsg('');
    const chosen = alternatives.find((a) => a.key === selectedDesignKey) || alternatives[0];
    if (!chosen) return;

    try {
      await onCreateFromDesign({
        name: `${businessName.trim() || 'Smart'} — ${chosen.title}`.slice(0, 150),
        subject: subject.trim() || null,
        previewText: body.trim().slice(0, 255) || null,
        status: 'DRAFT',
        designJson: chosen.designJson,
      });
    } catch (err) {
      setErrorMsg(err?.message || 'Could not create the selected design.');
    }
  };

  return (
    <Flex vertical gap="large">
      <Alert
        type="info"
        showIcon
        icon={<BulbOutlined />}
        title="AI provider not configured"
        description="Automated AI copy generation is not connected yet on the backend. You can still complete this guided workflow manually and generate 3 ready-to-edit designs built from your brand colors and content."
      />

      <Steps current={step} items={STEP_ITEMS} responsive />

      {errorMsg ? (
        <Alert type="error" showIcon title={errorMsg} closable onClose={() => setErrorMsg('')} />
      ) : null}

      <Card style={{ borderRadius: 14 }}>
        {step === 0 ? (
          <Flex vertical gap="middle">
            <Typography.Title level={4} style={{ margin: 0 }}>
              What is the goal of this email?
            </Typography.Title>
            <Row gutter={[16, 16]}>
              {PURPOSE_OPTIONS.map((item) => {
                const active = purpose === item.key;
                return (
                  <Col key={item.key} xs={24} md={8}>
                    <Card
                      hoverable
                      onClick={() => handleSelectPurpose(item.key)}
                      style={{
                        borderRadius: 12,
                        height: '100%',
                        borderColor: active ? '#4F46E5' : undefined,
                        borderWidth: active ? 2 : 1,
                      }}
                    >
                      <Flex vertical gap="small">
                        <Flex align="center" justify="space-between">
                          <MailOutlined style={{ fontSize: 20, color: '#4F46E5' }} />
                          {active ? <CheckCircleFilled style={{ color: '#4F46E5' }} /> : null}
                        </Flex>
                        <Typography.Title level={5} style={{ margin: 0 }}>
                          {item.title}
                        </Typography.Title>
                        <Typography.Text type="secondary">{item.description}</Typography.Text>
                      </Flex>
                    </Card>
                  </Col>
                );
              })}
            </Row>
          </Flex>
        ) : null}

        {step === 1 ? (
          <Form layout="vertical">
            <Typography.Title level={4} style={{ marginTop: 0 }}>
              Tell us about your business
            </Typography.Title>
            <Row gutter={[16, 0]}>
              <Col xs={24} md={12}>
                <Form.Item label="Business Name" required>
                  <Input
                    value={businessName}
                    maxLength={100}
                    placeholder="e.g., Acme Analytics"
                    onChange={(e) => setBusinessName(e.target.value)}
                  />
                </Form.Item>
              </Col>
              <Col xs={24} md={12}>
                <Form.Item label="Industry">
                  <Input
                    value={industry}
                    maxLength={100}
                    placeholder="e.g., B2B SaaS, Retail, Education"
                    onChange={(e) => setIndustry(e.target.value)}
                  />
                </Form.Item>
              </Col>
            </Row>
            <Form.Item label="Website URL (optional)" tooltip="You can continue without a website.">
              <Input
                value={websiteUrl}
                placeholder="https://yourcompany.com"
                onChange={(e) => setWebsiteUrl(e.target.value)}
              />
            </Form.Item>
            <Form.Item label="Business Description">
              <Input.TextArea
                rows={4}
                maxLength={500}
                showCount
                value={businessDescription}
                placeholder="Briefly describe what you offer and who your audience is."
                onChange={(e) => setBusinessDescription(e.target.value)}
              />
            </Form.Item>
          </Form>
        ) : null}

        {step === 2 ? (
          <Form layout="vertical">
            <Typography.Title level={4} style={{ marginTop: 0 }}>
              Brand Identity
            </Typography.Title>
            <Row gutter={[16, 0]}>
              <Col xs={24} md={8}>
                <Form.Item label="Primary Brand Color">
                  <Flex align="center" gap="small">
                    <ColorPicker
                      value={primaryColor}
                      onChange={(c) => setPrimaryColor(normalizeHexColor(c, '#4F46E5'))}
                    />
                    <Input value={primaryColor} onChange={(e) => setPrimaryColor(e.target.value)} />
                  </Flex>
                </Form.Item>
              </Col>
              <Col xs={24} md={8}>
                <Form.Item label="Secondary Color">
                  <Flex align="center" gap="small">
                    <ColorPicker
                      value={secondaryColor}
                      onChange={(c) => setSecondaryColor(normalizeHexColor(c, '#0F172A'))}
                    />
                    <Input value={secondaryColor} onChange={(e) => setSecondaryColor(e.target.value)} />
                  </Flex>
                </Form.Item>
              </Col>
              <Col xs={24} md={8}>
                <Form.Item label="Brand Style">
                  <Select value={brandStyle} options={BRAND_STYLE_OPTIONS} onChange={setBrandStyle} />
                </Form.Item>
              </Col>
            </Row>
            <Row gutter={[16, 0]}>
              <Col xs={24} md={12}>
                <Form.Item label="Logo URL (optional)" tooltip="Must use http:// or https://">
                  <Input
                    value={logoUrl}
                    placeholder="https://example.com/logo.png"
                    onChange={(e) => setLogoUrl(e.target.value)}
                  />
                </Form.Item>
              </Col>
              <Col xs={24} md={12}>
                <Form.Item label="Featured Image URL (optional)" tooltip="Must use http:// or https://">
                  <Input
                    value={heroImageUrl}
                    placeholder="https://example.com/hero.jpg"
                    onChange={(e) => setHeroImageUrl(e.target.value)}
                  />
                </Form.Item>
              </Col>
            </Row>
          </Form>
        ) : null}

        {step === 3 ? (
          <Form layout="vertical">
            <Typography.Title level={4} style={{ marginTop: 0 }}>
              Email Content
            </Typography.Title>
            <Typography.Paragraph type="secondary">
              Pre-filled with structured copy for your selected purpose. Customize freely before generating layouts.
            </Typography.Paragraph>
            <Form.Item label="Suggested Subject Line">
              <Input maxLength={255} value={subject} onChange={(e) => setSubject(e.target.value)} />
            </Form.Item>
            <Form.Item label="Headline" required>
              <Input maxLength={500} value={headline} onChange={(e) => setHeadline(e.target.value)} />
            </Form.Item>
            <Form.Item label="Email Body" required>
              <Input.TextArea
                rows={5}
                maxLength={5000}
                showCount
                value={body}
                onChange={(e) => setBody(e.target.value)}
              />
            </Form.Item>
            <Row gutter={[16, 0]}>
              <Col xs={24} md={10}>
                <Form.Item label="Call-to-Action Text">
                  <Input maxLength={120} value={ctaText} onChange={(e) => setCtaText(e.target.value)} />
                </Form.Item>
              </Col>
              <Col xs={24} md={14}>
                <Form.Item label="CTA Destination URL">
                  <Input value={ctaUrl} placeholder="https://example.com" onChange={(e) => setCtaUrl(e.target.value)} />
                </Form.Item>
              </Col>
            </Row>
          </Form>
        ) : null}

        {step === 4 ? (
          <Flex vertical gap="middle">
            <Typography.Title level={4} style={{ margin: 0 }}>
              Select a design to open in the editor
            </Typography.Title>
            <Row gutter={[16, 16]}>
              {alternatives.map((alt) => {
                const active = selectedDesignKey === alt.key;
                return (
                  <Col key={alt.key} xs={24} md={8}>
                    <Card
                      hoverable
                      onClick={() => setSelectedDesignKey(alt.key)}
                      style={{
                        borderRadius: 12,
                        height: '100%',
                        borderColor: active ? '#4F46E5' : undefined,
                        borderWidth: active ? 2 : 1,
                      }}
                    >
                      <Flex vertical gap="small">
                        <MiniSmartPreview alt={alt} />
                        <Flex align="center" justify="space-between" style={{ paddingTop: 4 }}>
                          <Typography.Text strong>{alt.title}</Typography.Text>
                          {active ? <CheckCircleFilled style={{ color: '#4F46E5' }} /> : null}
                        </Flex>
                        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                          {alt.subtitle}
                        </Typography.Text>
                        <Space size={4}>
                          <Tag color="geekblue" style={{ margin: 0 }}>
                            {brandStyle}
                          </Tag>
                        </Space>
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
        <Button
          icon={<ArrowLeftOutlined />}
          onClick={() => (step === 0 ? onBackToTypes() : setStep((s) => s - 1))}
        >
          Back
        </Button>

        {step < 4 ? (
          <Button type="primary" icon={<ArrowRightOutlined />} iconPlacement="end" onClick={handleNext}>
            Continue
          </Button>
        ) : (
          <Button
            type="primary"
            loading={isSubmitting}
            icon={<ArrowRightOutlined />}
            iconPlacement="end"
            onClick={handleSubmit}
          >
            Open in Drag & Drop Editor
          </Button>
        )}
      </Flex>
    </Flex>
  );
}
