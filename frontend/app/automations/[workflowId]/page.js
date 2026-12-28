'use client';

import { useParams } from 'next/navigation';
import AppLayout from '@/components/layout/AppLayout';
import WorkflowBuilder from '@/features/automations/components/WorkflowBuilder';

export default function AutomationDetailPage() {
  const params = useParams();
  const workflowId = typeof params?.workflowId === 'string' ? params.workflowId : null;

  return (
    <AppLayout>
      <WorkflowBuilder workflowId={workflowId} />
    </AppLayout>
  );
}
