'use client';

import { useParams } from 'next/navigation';
import AppLayout from '@/components/layout/AppLayout';
import FormSubmissionsView from '@/features/forms/components/FormSubmissionsView';

export default function FormSubmissionsPage() {
  const params = useParams();
  const formId = typeof params?.formId === 'string' ? params.formId : null;
  return (
    <AppLayout>
      <FormSubmissionsView formId={formId} />
    </AppLayout>
  );
}
