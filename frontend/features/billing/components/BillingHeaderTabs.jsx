'use client';

import { usePathname, useRouter } from 'next/navigation';
import { Alert, Flex, Tabs, Typography } from 'antd';
import { ROUTES } from '@/constants/routes';

const TAB_ITEMS = [
  { key: ROUTES.BILLING, label: 'Overview' },
  { key: ROUTES.BILLING_PLANS, label: 'Plans' },
  { key: ROUTES.BILLING_USAGE, label: 'Usage' },
  { key: ROUTES.BILLING_INVOICES, label: 'Invoices' },
];

export default function BillingHeaderTabs({ title, subtitle }) {
  const pathname = usePathname();
  const router = useRouter();

  return (
    <Flex vertical gap="middle">
      <div>
        <Typography.Title level={3} style={{ margin: 0 }}>
          {title}
        </Typography.Title>
        {subtitle && (
          <Typography.Text type="secondary">{subtitle}</Typography.Text>
        )}
      </div>

      <Alert
        type="info"
        showIcon
        title="Payment gateway checkout is not configured"
        description="MailPulse is running on its provider-neutral billing foundation. Plan prices shown are development placeholders, no real charges are executed, and plan changes are recorded as auditable requests."
      />

      <Tabs
        activeKey={pathname}
        items={TAB_ITEMS}
        onChange={(key) => router.push(key)}
      />
    </Flex>
  );
}
