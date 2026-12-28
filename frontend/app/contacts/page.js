'use client';

import AppLayout from '@/components/layout/AppLayout';
import ContactsManager from '@/features/audience/components/ContactsManager';

export default function ContactsPage() {
  return (
    <AppLayout>
      <ContactsManager />
    </AppLayout>
  );
}
