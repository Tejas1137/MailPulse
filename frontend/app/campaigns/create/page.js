'use client';

import AppLayout from '@/components/layout/AppLayout';
import CampaignWizard from '@/features/campaigns/components/CampaignWizard';

export default function CreateCampaignPage() {
  return (
    <AppLayout>
      <CampaignWizard />
    </AppLayout>
  );
}
