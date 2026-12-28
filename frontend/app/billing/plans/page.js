'use client';

import AppLayout from '@/components/layout/AppLayout';
import BillingPlansView from '@/features/billing/components/BillingPlansView';

export default function BillingPlansPage() {
  return (
    <AppLayout>
      <BillingPlansView />
    </AppLayout>
  );
}
