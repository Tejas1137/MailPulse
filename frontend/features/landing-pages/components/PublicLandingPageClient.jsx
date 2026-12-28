'use client';

import { useEffect } from 'react';
import { recordPublicLandingPageView } from '@/services/api/landingPageService';
import PublicLandingPageRenderer from './PublicLandingPageRenderer';

export default function PublicLandingPageClient({ slug, pageData }) {
  useEffect(() => {
    if (!slug) return;
    recordPublicLandingPageView(slug).catch(() => null);
  }, [slug]);

  return (
    <PublicLandingPageRenderer
      pageConfig={pageData}
      embeddedForms={pageData?.embeddedForms || {}}
    />
  );
}
