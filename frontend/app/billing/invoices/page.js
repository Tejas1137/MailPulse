'use client';

import AppLayout from '@/components/layout/AppLayout';
import BillingInvoicesView from '@/features/billing/components/BillingInvoicesView';

export default function BillingInvoicesPage() {
  return (
    <AppLayout>
      <BillingInvoicesView />
    </AppLayout>
  );
}
