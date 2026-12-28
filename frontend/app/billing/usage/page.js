'use client';

import AppLayout from '@/components/layout/AppLayout';
import BillingUsageView from '@/features/billing/components/BillingUsageView';

export default function BillingUsagePage() {
  return (
    <AppLayout>
      <BillingUsageView />
    </AppLayout>
  );
}
