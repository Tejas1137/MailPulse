'use client';

import { useParams } from 'next/navigation';
import AppLayout from '@/components/layout/AppLayout';
import FormBuilder from '@/features/forms/components/FormBuilder';

export default function FormDetailPage() {
  const params = useParams();
  const formId = typeof params?.formId === 'string' ? params.formId : null;
  return (
    <AppLayout>
      <FormBuilder formId={formId} />
    </AppLayout>
  );
}
