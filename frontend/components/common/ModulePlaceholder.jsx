'use client';

import { Flex } from 'antd';
import PageHeader from '@/components/layout/PageHeader';
import EmptyState from '@/components/common/EmptyState';

export default function ModulePlaceholder({ title, subtitle, description }) {
  return (
    <Flex vertical gap="large">
      <PageHeader title={title} subtitle={subtitle} />
      <EmptyState title={`${title} — Coming Soon`} description={description} />
    </Flex>
  );
}
