'use client';

import AppLayout from '@/components/layout/AppLayout';
import CustomFieldsManager from '@/features/audience/components/CustomFieldsManager';

export default function AudienceCustomFieldsPage() {
  return (
    <AppLayout>
      <CustomFieldsManager />
    </AppLayout>
  );
}
