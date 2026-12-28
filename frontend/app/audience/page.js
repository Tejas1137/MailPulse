'use client';

import AppLayout from '@/components/layout/AppLayout';
import AudienceOverview from '@/features/audience/components/AudienceOverview';

export default function AudiencePage() {
  return (
    <AppLayout>
      <AudienceOverview />
    </AppLayout>
  );
}
