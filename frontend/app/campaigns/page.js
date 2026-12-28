'use client';

import AppLayout from '@/components/layout/AppLayout';
import CampaignsList from '@/features/campaigns/components/CampaignsList';

export default function CampaignsPage() {
  return (
    <AppLayout>
      <CampaignsList />
    </AppLayout>
  );
}
