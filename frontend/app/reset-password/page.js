'use client';

import { Suspense } from 'react';
import { LockOutlined } from '@ant-design/icons';
import Loading from '@/components/common/Loading';
import AuthCardShell from '@/features/auth/AuthCardShell';
import ResetPasswordForm from '@/features/auth/ResetPasswordForm';

export default function ResetPasswordPage() {
  return (
    <Suspense
      fallback={
        <AuthCardShell
          title="Reset Password"
          subtitle="Loading password reset form..."
          icon={<LockOutlined />}
        >
          <Loading message="Preparing reset form..." />
        </AuthCardShell>
      }
    >
      <ResetPasswordForm />
    </Suspense>
  );
}
