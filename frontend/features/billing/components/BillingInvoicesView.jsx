'use client';

import { useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Descriptions,
  Divider,
  Drawer,
  Empty,
  Space,
  Table,
  Tag,
  Typography,
} from 'antd';
import dayjs from 'dayjs';
import { useInvoiceDetail, useInvoices } from '@/hooks/useBilling';
import { getUserFriendlyErrorMessage } from '@/utils/handleApiError';
import BillingHeaderTabs from './BillingHeaderTabs';

const STATUS_COLORS = {
  DRAFT: 'default',
  OPEN: 'blue',
  PAID: 'green',
  VOID: 'orange',
  UNCOLLECTIBLE: 'red',
};

export default function BillingInvoicesView() {
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState(null);

  const { data, isLoading, error } = useInvoices({ page, limit: 20 });
  const { data: detail, isLoading: detailLoading } = useInvoiceDetail(selectedId);

  const columns = [
    {
      title: 'Invoice #',
      dataIndex: 'invoiceNumber',
      key: 'invoiceNumber',
      render: (num, row) => (
        <Space>
          <Typography.Text strong>{num}</Typography.Text>
          {row.isDevSimulation && <Tag>Draft / Sim</Tag>}
        </Space>
      ),
    },
    {
      title: 'Status',
      dataIndex: 'status',
      key: 'status',
      render: (st) => <Tag color={STATUS_COLORS[st] || 'default'}>{st}</Tag>,
    },
    {
      title: 'Amount',
      dataIndex: 'displayTotal',
      key: 'displayTotal',
      render: (amt, row) => `${amt} (${row.currency})`,
    },
    {
      title: 'Issued (UTC)',
      dataIndex: 'issuedAt',
      key: 'issuedAt',
      render: (v) => (v ? dayjs(v).format('MMM D, YYYY') : '—'),
    },
    {
      title: 'Due (UTC)',
      dataIndex: 'dueAt',
      key: 'dueAt',
      render: (v) => (v ? dayjs(v).format('MMM D, YYYY') : '—'),
    },
    {
      title: 'Action',
      key: 'action',
      render: (_, row) => (
        <Button size="small" onClick={() => setSelectedId(row.id)}>
          View Details
        </Button>
      ),
    },
  ];

  return (
    <Space orientation="vertical" size="large" style={{ width: '100%' }}>
      <BillingHeaderTabs
        title="Invoices"
        subtitle="View invoice history, line items, currency totals, and tax configuration snapshots."
      />

      <Alert
        type="warning"
        showIcon
        title="Not legally compliant tax invoices"
        description="Invoices displayed here are billing foundation records generated with configurable tax rates and organization snapshots. Real payment collection and PDF rendering are deferred to a future payment-gateway phase."
      />

      {error && (
        <Alert
          type="error"
          showIcon
          title={getUserFriendlyErrorMessage(error, 'Failed to load invoices.')}
        />
      )}

      <Card title="Invoice History">
        {(data?.items || []).length === 0 && !isLoading ? (
          <Empty description="No invoices have been generated yet." />
        ) : (
          <Table
            rowKey="id"
            loading={isLoading}
            columns={columns}
            dataSource={data?.items || []}
            pagination={{
              current: page,
              pageSize: 20,
              total: data?.pagination?.total || 0,
              onChange: setPage,
            }}
          />
        )}
      </Card>

      <Drawer
        title={detail ? `Invoice ${detail.invoiceNumber}` : 'Invoice Details'}
        open={Boolean(selectedId)}
        onClose={() => setSelectedId(null)}
        size="large"
        loading={detailLoading}
      >
        {detail && (
          <Space orientation="vertical" size="large" style={{ width: '100%' }}>
            <Descriptions bordered column={2}>
              <Descriptions.Item label="Status">
                <Tag color={STATUS_COLORS[detail.status] || 'default'}>{detail.status}</Tag>
              </Descriptions.Item>
              <Descriptions.Item label="Currency">{detail.currency}</Descriptions.Item>
              <Descriptions.Item label="Subtotal">{detail.displaySubtotal}</Descriptions.Item>
              <Descriptions.Item label={`Tax ${detail.taxLabel ? `(${detail.taxLabel})` : ''}`}>
                {detail.displayTax}
              </Descriptions.Item>
              <Descriptions.Item label="Total" span={2}>
                <Typography.Text strong>{detail.displayTotal}</Typography.Text>
              </Descriptions.Item>
              <Descriptions.Item label="Issued">
                {detail.issuedAt ? dayjs(detail.issuedAt).format('MMM D, YYYY HH:mm UTC') : '—'}
              </Descriptions.Item>
              <Descriptions.Item label="Due">
                {detail.dueAt ? dayjs(detail.dueAt).format('MMM D, YYYY HH:mm UTC') : '—'}
              </Descriptions.Item>
            </Descriptions>

            <Divider titlePlacement="left">Line Items</Divider>
            <Table
              rowKey="id"
              pagination={false}
              dataSource={detail.lines || []}
              columns={[
                { title: 'Description', dataIndex: 'description', key: 'description' },
                { title: 'Qty', dataIndex: 'quantity', key: 'quantity' },
                { title: 'Unit', dataIndex: 'displayUnitAmount', key: 'displayUnitAmount' },
                { title: 'Total', dataIndex: 'displayTotal', key: 'displayTotal' },
              ]}
            />
          </Space>
        )}
      </Drawer>
    </Space>
  );
}
