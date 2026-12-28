'use client';

import Link from 'next/link';
import { Button, Card, Flex, Typography } from 'antd';
import { CreditCardOutlined } from '@ant-design/icons';
import AppLayout from '@/components/layout/AppLayout';
import ModulePlaceholder from '@/components/common/ModulePlaceholder';
import SendingMonitorCard from '@/features/admin/SendingMonitorCard';
import DeveloperSettingsSection from '@/features/developer/DeveloperSettingsSection';
import { ROUTES } from '@/constants/routes';

export default function SettingsPage() {
  return (
    <AppLayout>
      <Flex vertical gap="large">
        <ModulePlaceholder
          title="Settings"
          subtitle="Manage account workspace, domains, team members, and roles."
          description="Multi-tenant account settings, sender verification, and RBAC administration."
        />
        <Card
          title="Billing, Plans & Usage"
          extra={
            <Link href={ROUTES.BILLING}>
              <Button type="primary" icon={<CreditCardOutlined />}>
                Open Billing
              </Button>
            </Link>
          }
        >
          <Typography.Paragraph type="secondary" style={{ marginBottom: 0 }}>
            Review your current subscription, global billing profile, plan limits, usage history, and invoices.
          </Typography.Paragraph>
        </Card>
        <SendingMonitorCard />
        <DeveloperSettingsSection />
      </Flex>
    </AppLayout>
  );
}
