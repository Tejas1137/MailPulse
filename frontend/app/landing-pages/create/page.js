'use client';

import AppLayout from '@/components/layout/AppLayout';
import LandingPageBuilder from '@/features/landing-pages/components/LandingPageBuilder';

export default function CreateLandingPage() {
  return (
    <AppLayout>
      <LandingPageBuilder />
    </AppLayout>
  );
}
