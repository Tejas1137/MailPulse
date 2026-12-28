'use client';

import AppLayout from '@/components/layout/AppLayout';
import SegmentsManager from '@/features/audience/components/SegmentsManager';

export default function SegmentsPage() {
  return (
    <AppLayout>
      <SegmentsManager />
    </AppLayout>
  );
}
