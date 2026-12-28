'use client';

import AppLayout from '@/components/layout/AppLayout';
import ModulePlaceholder from '@/components/common/ModulePlaceholder';

export default function IntegrationsPage() {
  return (
    <AppLayout>
      <ModulePlaceholder
        title="Integrations"
        subtitle="Connect SMTP providers, CRMs, webhooks, and AI services."
        description="Provider adapters, webhook management, and API keys will be implemented in an upcoming module step."
      />
    </AppLayout>
  );
}
