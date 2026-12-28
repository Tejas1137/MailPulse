'use client';

import AppLayout from '@/components/layout/AppLayout';
import AutomationsDashboard from '@/features/automations/components/AutomationsDashboard';

export default function AutomationsPage() {
  return (
    <AppLayout>
      <AutomationsDashboard />
    </AppLayout>
  );
}
