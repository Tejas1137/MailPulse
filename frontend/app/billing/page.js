'use client';

import AppLayout from '@/components/layout/AppLayout';
import BillingOverviewView from '@/features/billing/components/BillingOverviewView';

export default function BillingPage() {
  return (
    <AppLayout>
      <BillingOverviewView />
    </AppLayout>
  );
}
