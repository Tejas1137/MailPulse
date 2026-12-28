'use client';

import { useParams } from 'next/navigation';
import AppLayout from '@/components/layout/AppLayout';
import LandingPageBuilder from '@/features/landing-pages/components/LandingPageBuilder';

export default function LandingPageDetailRoute() {
  const params = useParams();
  const pageId = typeof params?.pageId === 'string' ? params.pageId : null;
  return (
    <AppLayout>
      <LandingPageBuilder pageId={pageId} />
    </AppLayout>
  );
}
