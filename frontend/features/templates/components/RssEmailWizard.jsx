'use client';

import { useMemo, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Checkbox,
  Col,
  Divider,
  Flex,
  Form,
  Input,
  Radio,
  Row,
  Space,
  Steps,
  Tag,
  Typography,
} from 'antd';
import {
  ArrowLeftOutlined,
  ArrowRightOutlined,
  CheckCircleOutlined,
  LinkOutlined,
  SafetyCertificateOutlined,
} from '@ant-design/icons';
import { previewRssFeed } from '@/services/api/templateService';
import { getUserFriendlyErrorMessage } from '@/utils/handleApiError';
import { buildRssDigestDesign } from '../utils/templateModes';

const STEP_ITEMS = [
  { title: 'Feed URL' },
  { title: 'Content' },
  { title: 'Preview' },
  { title: 'Schedule' },
];

const FREQUENCY_OPTIONS = [
  { label: 'Daily digest', value: 'daily' },
  { label: 'Weekly digest', value: 'weekly' },
  { label: 'Monthly digest', value: 'monthly' },
  { label: 'New articles only', value: 'new_articles' },
];

export default function RssEmailWizard({ isSubmitting, onBackToTypes, onCreateFromDesign }) {
  const [step, setStep] = useState(0);
  const [feedUrl, setFeedUrl] = useState('');
  const [isValidating, setIsValidating] = useState(false);
  const [feedData, setFeedData] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');

  const [includeTitle, setIncludeTitle] = useState(true);
  const [includeExcerpt, setIncludeExcerpt] = useState(true);
  const [includeImage, setIncludeImage] = useState(true);
  const [includeLink, setIncludeLink] = useState(true);
  const [includeDate, setIncludeDate] = useState(true);
  const [frequency, setFrequency] = useState('weekly');
  const [templateName, setTemplateName] = useState('');

  const handleValidateFeed = async () => {
    setErrorMsg('');
    const trimmed = feedUrl.trim();
    if (!trimmed) {
      setErrorMsg('Please enter an RSS or Atom feed URL.');
      return;
    }

    setIsValidating(true);
    try {
      const data = await previewRssFeed(trimmed);
      setFeedData(data);
      if (!templateName) {
        setTemplateName(`${data.feedTitle || 'RSS'} Digest`.slice(0, 150));
      }
    } catch (err) {
      setFeedData(null);
      setErrorMsg(
        getUserFriendlyErrorMessage(
          err,
          'Could not validate the RSS feed URL. Only public http/https XML feeds are allowed.',
        ),
      );
    } finally {
      setIsValidating(false);
    }
  };

  const digestDesign = useMemo(
    () =>
      buildRssDigestDesign({
        feed: feedData,
        includeTitle,
        includeExcerpt,
        includeImage,
        includeLink,
        includeDate,
        frequency,
        maxArticles: 5,
      }),
    [feedData, includeTitle, includeExcerpt, includeImage, includeLink, includeDate, frequency],
  );

  const handleSaveDraft = async () => {
    setErrorMsg('');
    if (!feedData) {
      setErrorMsg('Please validate a valid RSS feed first.');
      return;
    }

    try {
      await onCreateFromDesign({
        name: (templateName.trim() || `${feedData.feedTitle || 'RSS'} Digest`).slice(0, 150),
        subject: `${feedData.feedTitle || 'Latest Updates'} — ${frequency.replace('_', ' ')} digest`.slice(0, 255),
        previewText: (feedData.feedDescription || 'Latest articles curated from your RSS feed.').slice(0, 255),
        status: 'DRAFT',
        designJson: digestDesign,
      });
    } catch (err) {
      setErrorMsg(err?.message || 'Failed to save RSS digest draft.');
    }
  };

  const previewArticles = (feedData?.items || []).slice(0, 5);

  return (
    <Flex vertical gap="large">
      <Alert
        type="warning"
        showIcon
        icon={<SafetyCertificateOutlined />}
        title="Draft-only RSS workflow (scheduler pending)"
        description="Feed fetching is SSRF-protected and sanitized server-side. Automated recurring delivery requires the upcoming campaign scheduling worker, so this wizard saves your digest layout as a draft template."
      />

      <Steps current={step} items={STEP_ITEMS} responsive />

      {errorMsg ? (
        <Alert type="error" showIcon title={errorMsg} closable onClose={() => setErrorMsg('')} />
      ) : null}

      <Card style={{ borderRadius: 14 }}>
        {step === 0 ? (
          <Flex vertical gap="middle">
            <Typography.Title level={4} style={{ margin: 0 }}>
              Connect your RSS or Atom feed
            </Typography.Title>
            <Form layout="vertical">
              <Form.Item label="Public RSS Feed URL" required>
                <Space.Compact style={{ width: '100%' }}>
                  <Input
                    prefix={<LinkOutlined />}
                    value={feedUrl}
                    placeholder="https://example.com/feed.xml"
                    onChange={(e) => setFeedUrl(e.target.value)}
                    onPressEnter={handleValidateFeed}
                  />
                  <Button type="primary" loading={isValidating} onClick={handleValidateFeed}>
                    Validate Feed
                  </Button>
                </Space.Compact>
              </Form.Item>
            </Form>

            {feedData ? (
              <Card size="small" style={{ backgroundColor: '#F8FAFC', borderRadius: 10 }}>
                <Flex vertical gap="small">
                  <Space size="small">
                    <CheckCircleOutlined style={{ color: '#16A34A' }} />
                    <Typography.Text strong>{feedData.feedTitle}</Typography.Text>
                    <Tag color="success">{feedData.items?.length || 0} articles</Tag>
                  </Space>
                  {feedData.feedDescription ? (
                    <Typography.Text type="secondary">{feedData.feedDescription}</Typography.Text>
                  ) : null}
                  <Divider style={{ margin: '6px 0' }} />
                  {(feedData.items || []).slice(0, 4).map((item, idx) => (
                    <Typography.Text key={idx} ellipsis>
                      • {item.title}
                    </Typography.Text>
                  ))}
                </Flex>
              </Card>
            ) : (
              <Typography.Text type="secondary">
                Private IPs, localhost URLs, redirects to internal addresses, XXE XML declarations,
                and feeds over 512 KB are automatically rejected.
              </Typography.Text>
            )}
          </Flex>
        ) : null}

        {step === 1 ? (
          <Flex vertical gap="middle">
            <Typography.Title level={4} style={{ margin: 0 }}>
              Select article content to include
            </Typography.Title>
            <Flex vertical gap="small">
              <Checkbox checked={includeTitle} onChange={(e) => setIncludeTitle(e.target.checked)}>
                Article title
              </Checkbox>
              <Checkbox checked={includeExcerpt} onChange={(e) => setIncludeExcerpt(e.target.checked)}>
                Description / excerpt (sanitized plain text)
              </Checkbox>
              <Checkbox checked={includeImage} onChange={(e) => setIncludeImage(e.target.checked)}>
                Featured image (when provided via http/https)
              </Checkbox>
              <Checkbox checked={includeLink} onChange={(e) => setIncludeLink(e.target.checked)}>
                Read Article button link
              </Checkbox>
              <Checkbox checked={includeDate} onChange={(e) => setIncludeDate(e.target.checked)}>
                Published date
              </Checkbox>
            </Flex>
          </Flex>
        ) : null}

        {step === 2 ? (
          <Flex vertical gap="middle">
            <Typography.Title level={4} style={{ margin: 0 }}>
              Digest Preview
            </Typography.Title>
            <Flex
              vertical
              style={{
                maxWidth: 600,
                width: '100%',
                margin: '0 auto',
                border: '1px solid #E2E8F0',
                borderRadius: 10,
                overflow: 'hidden',
                backgroundColor: '#FFFFFF',
              }}
            >
              <Flex vertical align="center" gap={4} style={{ backgroundColor: '#0F172A', padding: '20px 16px' }}>
                <Tag color="geekblue" style={{ margin: 0 }}>
                  RSS DIGEST · {frequency.replace('_', ' ').toUpperCase()}
                </Tag>
                <Typography.Title level={4} style={{ margin: 0, color: '#FFFFFF' }}>
                  {feedData?.feedTitle}
                </Typography.Title>
              </Flex>
              <Flex vertical gap="middle" style={{ padding: 20 }}>
                {previewArticles.length === 0 ? (
                  <Typography.Text type="secondary">No articles returned by this feed.</Typography.Text>
                ) : (
                  previewArticles.map((article, idx) => (
                    <Flex key={idx} vertical gap={4}>
                      {includeDate && article.publishedAt ? (
                        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                          {new Date(article.publishedAt).toDateString()}
                        </Typography.Text>
                      ) : null}
                      {includeTitle ? (
                        <Typography.Title level={5} style={{ margin: 0 }}>
                          {article.title}
                        </Typography.Title>
                      ) : null}
                      {includeExcerpt && article.excerpt ? (
                        <Typography.Text type="secondary">{article.excerpt}</Typography.Text>
                      ) : null}
                      {includeLink && article.link ? (
                        <Typography.Text style={{ color: '#4F46E5', fontSize: 13 }}>
                          Read Article →
                        </Typography.Text>
                      ) : null}
                      <Divider style={{ margin: '8px 0 0' }} />
                    </Flex>
                  ))
                )}
              </Flex>
            </Flex>
          </Flex>
        ) : null}

        {step === 3 ? (
          <Form layout="vertical">
            <Typography.Title level={4} style={{ marginTop: 0 }}>
              Digest Preferences & Draft Name
            </Typography.Title>
            <Form.Item label="Template Name" required>
              <Input
                maxLength={150}
                value={templateName}
                onChange={(e) => setTemplateName(e.target.value)}
                placeholder="e.g., Weekly Blog Digest"
              />
            </Form.Item>
            <Form.Item label="Intended Delivery Frequency (saved as draft note)">
              <Radio.Group value={frequency} onChange={(e) => setFrequency(e.target.value)}>
                <Flex vertical gap="small">
                  {FREQUENCY_OPTIONS.map((opt) => (
                    <Radio key={opt.value} value={opt.value}>
                      {opt.label}
                    </Radio>
                  ))}
                </Flex>
              </Radio.Group>
            </Form.Item>
            <Alert
              type="info"
              showIcon
              title="Manual send / scheduling pending"
              description="Automatic recurring RSS delivery will be enabled once the campaign scheduler module is implemented. Saving now creates an editable draft template inside your library."
            />
          </Form>
        ) : null}
      </Card>

      <Flex align="center" justify="space-between">
        <Button
          icon={<ArrowLeftOutlined />}
          onClick={() => (step === 0 ? onBackToTypes() : setStep((s) => s - 1))}
        >
          Back
        </Button>

        {step < 3 ? (
          <Button
            type="primary"
            disabled={step === 0 && !feedData}
            icon={<ArrowRightOutlined />}
            iconPlacement="end"
            onClick={() => setStep((s) => s + 1)}
          >
            Continue
          </Button>
        ) : (
          <Button
            type="primary"
            loading={isSubmitting}
            icon={<ArrowRightOutlined />}
            iconPlacement="end"
            onClick={handleSaveDraft}
          >
            Save Draft & Open Editor
          </Button>
        )}
      </Flex>
    </Flex>
  );
}
