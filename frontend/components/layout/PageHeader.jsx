'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Breadcrumb, Flex, Space, Typography } from 'antd';
import { HomeOutlined } from '@ant-design/icons';
import { ROUTE_LABELS } from '@/constants/navigation';
import { ROUTES } from '@/constants/routes';

export default function PageHeader({ title, subtitle, extra }) {
  const pathname = usePathname();

  const segments = pathname.split('/').filter(Boolean);
  const breadcrumbItems = [
    {
      title: (
        <Link href={ROUTES.DASHBOARD}>
          <HomeOutlined />
        </Link>
      ),
    },
    ...segments.map((segment, index) => {
      const href = '/' + segments.slice(0, index + 1).join('/');
      const label = ROUTE_LABELS[href] || segment.charAt(0).toUpperCase() + segment.slice(1);
      const isLast = index === segments.length - 1;
      return {
        title: isLast ? label : <Link href={href}>{label}</Link>,
      };
    }),
  ];

  return (
    <Flex vertical gap="small">
      <Breadcrumb items={breadcrumbItems} />
      <Flex align="center" justify="space-between" wrap="wrap" gap="middle">
        <Space orientation="vertical" size={0}>
          <Typography.Title level={3}>{title}</Typography.Title>
          {subtitle ? <Typography.Text type="secondary">{subtitle}</Typography.Text> : null}
        </Space>
        {extra ? <div>{extra}</div> : null}
      </Flex>
    </Flex>
  );
}
