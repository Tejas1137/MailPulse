'use client';

import AppLayout from '@/components/layout/AppLayout';
import WorkflowBuilder from '@/features/automations/components/WorkflowBuilder';

export default function CreateAutomationPage() {
  return (
    <AppLayout>
      <WorkflowBuilder />
    </AppLayout>
  );
}
