'use client';

import { Suspense } from 'react';
import { MailOutlined } from '@ant-design/icons';
import Loading from '@/components/common/Loading';
import AuthCardShell from '@/features/auth/AuthCardShell';
import VerifyEmailView from '@/features/auth/VerifyEmailView';

export default function VerifyEmailPage() {
  return (
    <Suspense
      fallback={
        <AuthCardShell
          title="Verify Email Address"
          subtitle="Loading verification details..."
          icon={<MailOutlined />}
        >
          <Loading message="Preparing verification..." />
        </AuthCardShell>
      }
    >
      <VerifyEmailView />
    </Suspense>
  );
}
