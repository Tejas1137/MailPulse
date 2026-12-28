'use client';

import { Suspense } from 'react';
import { TeamOutlined } from '@ant-design/icons';
import Loading from '@/components/common/Loading';
import AuthCardShell from '@/features/auth/AuthCardShell';
import AcceptInvitationForm from '@/features/auth/AcceptInvitationForm';

export default function AcceptInvitationPage() {
  return (
    <Suspense
      fallback={
        <AuthCardShell
          title="Accept Organization Invitation"
          subtitle="Loading invitation details..."
          icon={<TeamOutlined />}
        >
          <Loading message="Preparing invitation..." />
        </AuthCardShell>
      }
    >
      <AcceptInvitationForm />
    </Suspense>
  );
}
