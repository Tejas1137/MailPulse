'use client';

import { Alert, Card, Empty, Space, Typography } from 'antd';
import { useQuery } from '@tanstack/react-query';
import SuperAdminLayout from '@/features/super-admin/components/SuperAdminLayout';
import { superAdminService } from '@/services/api/superAdminService';

export default function SuperAdminDomainsPage() {
  const { data, isLoading, error } = useQuery({
    queryKey: ['super-admin', 'domains'],
    queryFn: superAdminService.getDomains,
  });

  return (
    <SuperAdminLayout>
      <Space orientation="vertical" size="large" style={{ width: '100%' }}>
        <Typography.Title level={3} style={{ margin: 0 }}>Sending Domains & IP Monitoring</Typography.Title>
        {error && <Alert type="error" showIcon title="Failed to load domain status." />}
        <Card loading={isLoading}>
          <Alert
            type="warning"
            showIcon
            title="Not Configured / Not Implemented"
            description={
              data?.message ||
              'Sending domain verification (SPF/DKIM/DMARC) and IP reputation tracking are not implemented yet. No DNS or SMTP changes are performed in Phase 10J.'
            }
          />
          <Empty
            style={{ marginTop: 24 }}
            description="No sending domains or IP reputation records exist yet."
          />
        </Card>
      </Space>
    </SuperAdminLayout>
  );
}
