'use client';

import AppLayout from '@/components/layout/AppLayout';
import ContactListsManager from '@/features/audience/components/ContactListsManager';

export default function AudienceListsPage() {
  return (
    <AppLayout>
      <ContactListsManager />
    </AppLayout>
  );
}
