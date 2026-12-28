'use client';

import { Suspense } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { Button, Flex, Layout, Result, Spin, Typography } from 'antd';
import { ArrowLeftOutlined } from '@ant-design/icons';
import AuthGuard from '@/features/auth/AuthGuard';
import ErrorMessage from '@/components/common/ErrorMessage';
import { useTemplateDetail } from '@/hooks/useTemplates';
import { useAuthStore } from '@/store/useAuthStore';
import { ROUTES } from '@/constants/routes';
import { getUserFriendlyErrorMessage } from '@/utils/handleApiError';
import { detectTemplateMode } from '@/features/templates/utils/templateModes';
import TemplateEditor from '@/features/templates/components/TemplateEditor';
import PlainTextEditor from '@/features/templates/components/PlainTextEditor';
import CodeEmailEditor from '@/features/templates/components/CodeEmailEditor';

const { Content } = Layout;

function TemplateEditorRouter() {
  const params = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();

  const templateId = Array.isArray(params?.templateId)
    ? params.templateId[0]
    : params?.templateId;
  const explicitMode = searchParams?.get('mode');

  const membership = useAuthStore((state) => state.membership);
  const canView = Boolean(membership?.role?.permissions?.templates?.view);

  const { data: template, isLoading, isError, error, refetch } = useTemplateDetail(templateId, {
    enabled: canView && Boolean(templateId),
  });

  if (!canView) {
    return (
      <Layout>
        <Content>
          <Result
            status="403"
            title="Access restricted"
            subTitle="Your current role does not have permission to view email templates."
            extra={
              <Button
                type="primary"
                icon={<ArrowLeftOutlined />}
                onClick={() => router.push(ROUTES.TEMPLATES)}
              >
                Back to Templates
              </Button>
            }
          />
        </Content>
      </Layout>
    );
  }

  if (isLoading) {
    return (
      <Layout>
        <Content>
          <Flex vertical align="center" justify="center" gap="middle" style={{ minHeight: '80vh' }}>
            <Spin size="large" />
            <Typography.Text type="secondary">Loading template...</Typography.Text>
          </Flex>
        </Content>
      </Layout>
    );
  }

  if (isError) {
    const status = error?.status || error?.response?.status;
    if (status === 404 || status === 400) {
      return (
        <Layout>
          <Content>
            <Result
              status="404"
              title="Template not found"
              subTitle="This template may have been deleted or belongs to another organization."
              extra={
                <Button
                  type="primary"
                  icon={<ArrowLeftOutlined />}
                  onClick={() => router.push(ROUTES.TEMPLATES)}
                >
                  Back to Templates
                </Button>
              }
            />
          </Content>
        </Layout>
      );
    }

    return (
      <Layout>
        <Content style={{ padding: 24 }}>
          <ErrorMessage
            title="Could not load template"
            description={getUserFriendlyErrorMessage(error, 'Failed to fetch this template.')}
            onRetry={() => refetch()}
          />
        </Content>
      </Layout>
    );
  }

  const mode = detectTemplateMode(template, explicitMode);

  if (mode === 'plain-text') {
    return <PlainTextEditor template={template} />;
  }

  if (mode === 'code') {
    return <CodeEmailEditor template={template} />;
  }

  return <TemplateEditor templateId={templateId} />;
}

export default function TemplateEditorPage() {
  return (
    <AuthGuard>
      <Suspense
        fallback={
          <Layout>
            <Content>
              <Flex vertical align="center" justify="center" gap="middle" style={{ minHeight: '80vh' }}>
                <Spin size="large" />
                <Typography.Text type="secondary">Loading template...</Typography.Text>
              </Flex>
            </Content>
          </Layout>
        }
      >
        <TemplateEditorRouter />
      </Suspense>
    </AuthGuard>
  );
}
