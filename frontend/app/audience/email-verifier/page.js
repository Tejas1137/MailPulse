'use client';

import AppLayout from '@/components/layout/AppLayout';
import EmailVerifierManager from '@/features/audience/components/EmailVerifierManager';

export default function EmailVerifierPage() {
  return (
    <AppLayout>
      <EmailVerifierManager />
    </AppLayout>
  );
}
