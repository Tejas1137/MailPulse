'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { Flex, Result, Spin } from 'antd';
import { getPublicForm, submitPublicForm } from '@/services/api/formService';
import PublicFormRenderer from '@/features/forms/components/PublicFormRenderer';

export default function PublicHostedFormPage() {
  const params = useParams();
  const slug = typeof params?.slug === 'string' ? params.slug : '';

  const [loading, setLoading] = useState(true);
  const [formConfig, setFormConfig] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitResult, setSubmitResult] = useState(null);
  const [submitError, setSubmitError] = useState('');

  useEffect(() => {
    if (!slug) {
      setLoadError('Form link is missing.');
      setLoading(false);
      return;
    }
    let mounted = true;
    getPublicForm(slug)
      .then((res) => {
        if (!mounted) return;
        setFormConfig(res);
      })
      .catch((err) => {
        if (!mounted) return;
        setLoadError(
          err?.response?.data?.message || 'This signup form is unavailable or no longer published.',
        );
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [slug]);

  const handleSubmit = async (payload) => {
    setSubmitting(true);
    setSubmitError('');
    try {
      const res = await submitPublicForm(slug, payload);
      setSubmitResult(res);
      if (res?.redirectUrl && typeof window !== 'undefined') {
        setTimeout(() => {
          window.location.href = res.redirectUrl;
        }, 1200);
      }
    } catch (err) {
      setSubmitError(
        err?.response?.data?.message || err?.message || 'Could not submit form. Please try again.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Flex
      align="center"
      justify="center"
      style={{ minHeight: '100vh', padding: 16, backgroundColor: '#F1F5F9' }}
    >
      {loading ? (
        <Spin size="large" />
      ) : loadError ? (
        <Result status="404" title="Form Unavailable" subTitle={loadError} />
      ) : (
        <PublicFormRenderer
          formConfig={formConfig}
          onSubmit={handleSubmit}
          submitting={submitting}
          submitResult={submitResult}
          submitError={submitError}
        />
      )}
    </Flex>
  );
}
