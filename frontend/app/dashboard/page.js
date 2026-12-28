'use client';

import AppLayout from '@/components/layout/AppLayout';
import DashboardOverview from '@/features/dashboard/DashboardOverview';

export default function DashboardPage() {
  return (
    <AppLayout>
      <DashboardOverview />
    </AppLayout>
  );
}
