'use client';

import { useParams } from 'next/navigation';
import AppLayout from '@/components/layout/AppLayout';
import LandingPageAnalyticsView from '@/features/landing-pages/components/LandingPageAnalyticsView';

export default function LandingPageAnalyticsRoute() {
  const params = useParams();
  const pageId = typeof params?.pageId === 'string' ? params.pageId : null;
  return (
    <AppLayout>
      <LandingPageAnalyticsView pageId={pageId} />
    </AppLayout>
  );
}
