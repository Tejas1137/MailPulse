'use client';

import AppLayout from '@/components/layout/AppLayout';
import CreateEmailWizard from '@/features/templates/components/CreateEmailWizard';

export default function NewTemplatePage() {
  return (
    <AppLayout>
      <CreateEmailWizard />
    </AppLayout>
  );
}
