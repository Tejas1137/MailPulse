'use client';

import { useParams } from 'next/navigation';
import AppLayout from '@/components/layout/AppLayout';
import CampaignWizard from '@/features/campaigns/components/CampaignWizard';

export default function CampaignDetailPage() {
  const params = useParams();
  const campaignId = typeof params?.campaignId === 'string' ? params.campaignId : null;

  return (
    <AppLayout>
      <CampaignWizard campaignId={campaignId} />
    </AppLayout>
  );
}
