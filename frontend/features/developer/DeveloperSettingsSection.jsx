'use client';

import { useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Checkbox,
  Divider,
  Drawer,
  Empty,
  Form,
  Input,
  Modal,
  Popconfirm,
  Space,
  Table,
  Tabs,
  Tag,
  Typography,
  message,
} from 'antd';
import {
  ApiOutlined,
  CopyOutlined,
  DeleteOutlined,
  EyeOutlined,
  KeyOutlined,
  PauseCircleOutlined,
  PlayCircleOutlined,
  PlusOutlined,
  ReloadOutlined,
  StopOutlined,
} from '@ant-design/icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import dayjs from 'dayjs';
import {
  createApiKey,
  createWebhook,
  deleteWebhook,
  getDeveloperMetadata,
  listApiKeys,
  listDeveloperAuditLogs,
  listWebhookDeliveries,
  listWebhooks,
  pauseWebhook,
  resumeWebhook,
  retryWebhookDelivery,
  revokeApiKey,
} from '@/services/api/developerService';

const { Text, Paragraph } = Typography;

const CURL_EXAMPLE = `curl -X GET "https://api.your-domain.com/api/v1/public-api/contacts?page=1&limit=20" \\
  -H "X-API-Key: mp_live_YOUR_KEY"`;

const FETCH_EXAMPLE = `const res = await fetch("https://api.your-domain.com/api/v1/public-api/contacts", {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    "X-API-Key": "mp_live_YOUR_KEY",
    "Idempotency-Key": "req-unique-001",
  },
  body: JSON.stringify({ email: "alex@example.com", firstName: "Alex" }),
});
const data = await res.json();`;

const HMAC_EXAMPLE = `import crypto from "node:crypto";

function verifyMailPulseSignature(rawBody, timestamp, signatureHeader, secret) {
  const expected = "v1=" + crypto
    .createHmac("sha256", secret)
    .update(\`\${timestamp}.\${rawBody}\`, "utf8")
    .digest("hex");
  return crypto.timingSafeEqual(Buffer.from(signatureHeader), Buffer.from(expected));
}`;

export default function DeveloperSettingsSection() {
  const qc = useQueryClient();

  const [keyModalOpen, setKeyModalOpen] = useState(false);
  const [createdKeySecret, setCreatedKeySecret] = useState(null);
  const [whModalOpen, setWhModalOpen] = useState(false);
  const [createdWhSecret, setCreatedWhSecret] = useState(null);
  const [deliveryWebhookId, setDeliveryWebhookId] = useState(null);

  const [keyForm] = Form.useForm();
  const [whForm] = Form.useForm();

  const metaQuery = useQuery({ queryKey: ['dev', 'meta'], queryFn: getDeveloperMetadata });
  const keysQuery = useQuery({ queryKey: ['dev', 'keys'], queryFn: listApiKeys });
  const whQuery = useQuery({ queryKey: ['dev', 'webhooks'], queryFn: listWebhooks });
  const auditQuery = useQuery({ queryKey: ['dev', 'audit'], queryFn: () => listDeveloperAuditLogs({ page: 1, limit: 25 }) });
  const deliveriesQuery = useQuery({
    queryKey: ['dev', 'deliveries', deliveryWebhookId],
    queryFn: () => listWebhookDeliveries(deliveryWebhookId, { page: 1, limit: 25 }),
    enabled: Boolean(deliveryWebhookId),
  });

  const createKeyMut = useMutation({
    mutationFn: createApiKey,
    onSuccess: (res) => {
      setCreatedKeySecret(res);
      setKeyModalOpen(false);
      keyForm.resetFields();
      qc.invalidateQueries({ queryKey: ['dev'] });
    },
    onError: (err) => message.error(err?.response?.data?.message || 'Could not create API key.'),
  });

  const revokeKeyMut = useMutation({
    mutationFn: revokeApiKey,
    onSuccess: () => {
      message.success('API key revoked immediately.');
      qc.invalidateQueries({ queryKey: ['dev'] });
    },
    onError: (err) => message.error(err?.response?.data?.message || 'Could not revoke API key.'),
  });

  const createWhMut = useMutation({
    mutationFn: createWebhook,
    onSuccess: (res) => {
      setCreatedWhSecret(res);
      setWhModalOpen(false);
      whForm.resetFields();
      qc.invalidateQueries({ queryKey: ['dev'] });
    },
    onError: (err) => message.error(err?.response?.data?.message || 'Could not create webhook.'),
  });

  const toggleWhMut = useMutation({
    mutationFn: ({ id, action }) => (action === 'pause' ? pauseWebhook(id) : action === 'resume' ? resumeWebhook(id) : deleteWebhook(id)),
    onSuccess: () => {
      message.success('Webhook updated.');
      qc.invalidateQueries({ queryKey: ['dev'] });
    },
  });

  const replayMut = useMutation({
    mutationFn: retryWebhookDelivery,
    onSuccess: () => {
      message.success('Webhook delivery queued for replay.');
      deliveriesQuery.refetch();
    },
    onError: (err) => message.error(err?.response?.data?.message || 'Could not replay delivery.'),
  });

  const copy = async (text) => {
    await navigator.clipboard.writeText(text).catch(() => null);
    message.success('Copied to clipboard!');
  };

  const scopeOptions = (metaQuery.data?.allowedScopeKeys || []).map((s) => ({ label: s, value: s }));
  const eventOptions = (metaQuery.data?.webhookEvents || []).map((e) => ({ label: e, value: e }));

  return (
    <Card
      title={
        <Space>
          <ApiOutlined />
          <span>Developer API, API Keys &amp; Outbound Webhooks</span>
        </Space>
      }
    >
      <Tabs
        items={[
          {
            key: 'keys',
            label: `API Keys (${keysQuery.data?.items?.length || 0})`,
            children: (
              <Space orientation="vertical" size={16} style={{ width: '100%' }}>
                <Space>
                  <Button type="primary" icon={<KeyOutlined />} onClick={() => setKeyModalOpen(true)}>
                    Create API Key
                  </Button>
                  <Button icon={<ReloadOutlined />} onClick={() => keysQuery.refetch()}>Refresh</Button>
                </Space>

                {createdKeySecret ? (
                  <Alert
                    type="warning"
                    showIcon
                    closable
                    onClose={() => setCreatedKeySecret(null)}
                    title="Copy Your API Key Now (Shown Only Once)"
                    description={
                      <Space.Compact style={{ width: '100%', marginTop: 8 }}>
                        <Input readOnly value={createdKeySecret.apiKey} />
                        <Button icon={<CopyOutlined />} onClick={() => copy(createdKeySecret.apiKey)}>Copy</Button>
                      </Space.Compact>
                    }
                  />
                ) : null}

                <Table
                  rowKey="id"
                  loading={keysQuery.isLoading}
                  dataSource={keysQuery.data?.items || []}
                  locale={{ emptyText: <Empty description="No API keys created yet." /> }}
                  columns={[
                    { title: 'Name', dataIndex: 'name', key: 'name' },
                    { title: 'Prefix', dataIndex: 'keyPrefix', key: 'keyPrefix', render: (p) => <Text code>{p}…</Text> },
                    {
                      title: 'Scopes',
                      dataIndex: 'scopes',
                      key: 'scopes',
                      render: (scopes) => (
                        <Space wrap size={4}>
                          {(scopes || []).map((s) => <Tag key={s}>{s}</Tag>)}
                        </Space>
                      ),
                    },
                    {
                      title: 'Status',
                      dataIndex: 'status',
                      key: 'status',
                      render: (st) => <Tag color={st === 'ACTIVE' ? 'success' : st === 'REVOKED' ? 'error' : 'default'}>{st}</Tag>,
                    },
                    { title: 'Requests', dataIndex: 'requestCount', key: 'requestCount', align: 'center' },
                    { title: 'Last Used', dataIndex: 'lastUsedAt', key: 'lastUsedAt', render: (d) => (d ? dayjs(d).format('YYYY-MM-DD HH:mm') : 'Never') },
                    {
                      title: 'Action',
                      key: 'action',
                      render: (_, r) =>
                        r.status === 'ACTIVE' ? (
                          <Popconfirm title="Revoke this API key immediately?" onConfirm={() => revokeKeyMut.mutate(r.id)}>
                            <Button size="small" danger icon={<StopOutlined />}>Revoke</Button>
                          </Popconfirm>
                        ) : null,
                    },
                  ]}
                />
              </Space>
            ),
          },
          {
            key: 'webhooks',
            label: `Webhooks (${whQuery.data?.items?.length || 0})`,
            children: (
              <Space orientation="vertical" size={16} style={{ width: '100%' }}>
                <Space>
                  <Button type="primary" icon={<PlusOutlined />} onClick={() => setWhModalOpen(true)}>
                    Add Webhook Endpoint
                  </Button>
                  <Button icon={<ReloadOutlined />} onClick={() => whQuery.refetch()}>Refresh</Button>
                </Space>

                {createdWhSecret ? (
                  <Alert
                    type="warning"
                    showIcon
                    closable
                    onClose={() => setCreatedWhSecret(null)}
                    title="Copy Your Webhook Signing Secret Now (Shown Only Once)"
                    description={
                      <Space.Compact style={{ width: '100%', marginTop: 8 }}>
                        <Input readOnly value={createdWhSecret.signingSecret} />
                        <Button icon={<CopyOutlined />} onClick={() => copy(createdWhSecret.signingSecret)}>Copy</Button>
                      </Space.Compact>
                    }
                  />
                ) : null}

                <Table
                  rowKey="id"
                  loading={whQuery.isLoading}
                  dataSource={whQuery.data?.items || []}
                  locale={{ emptyText: <Empty description="No webhook endpoints configured yet." /> }}
                  columns={[
                    { title: 'Name', dataIndex: 'name', key: 'name' },
                    { title: 'Endpoint URL', dataIndex: 'url', key: 'url', ellipsis: true },
                    { title: 'Events', dataIndex: 'events', key: 'events', render: (e) => `${(e || []).length} event(s)` },
                    { title: 'Status', dataIndex: 'status', key: 'status', render: (st) => <Tag color={st === 'ACTIVE' ? 'success' : 'warning'}>{st}</Tag> },
                    { title: 'Deliveries', dataIndex: 'deliveryCount', key: 'deliveryCount', align: 'center' },
                    {
                      title: 'Actions',
                      key: 'actions',
                      render: (_, r) => (
                        <Space size={4}>
                          <Button size="small" icon={<EyeOutlined />} onClick={() => setDeliveryWebhookId(r.id)}>Deliveries</Button>
                          {r.status === 'ACTIVE' ? (
                            <Button size="small" icon={<PauseCircleOutlined />} onClick={() => toggleWhMut.mutate({ id: r.id, action: 'pause' })} />
                          ) : (
                            <Button size="small" icon={<PlayCircleOutlined />} onClick={() => toggleWhMut.mutate({ id: r.id, action: 'resume' })} />
                          )}
                          <Popconfirm title="Delete webhook endpoint?" onConfirm={() => toggleWhMut.mutate({ id: r.id, action: 'delete' })}>
                            <Button size="small" danger icon={<DeleteOutlined />} />
                          </Popconfirm>
                        </Space>
                      ),
                    },
                  ]}
                />
              </Space>
            ),
          },
          {
            key: 'audit',
            label: 'Audit Logs',
            children: (
              <Table
                rowKey="id"
                loading={auditQuery.isLoading}
                dataSource={auditQuery.data?.items || []}
                columns={[
                  { title: 'Action', dataIndex: 'action', key: 'action', render: (a) => <Tag color="blue">{a}</Tag> },
                  { title: 'Resource', dataIndex: 'resourceType', key: 'resourceType' },
                  { title: 'Timestamp', dataIndex: 'createdAt', key: 'createdAt', render: (d) => dayjs(d).format('YYYY-MM-DD HH:mm:ss') },
                ]}
              />
            ),
          },
          {
            key: 'docs',
            label: 'Docs & Examples',
            children: (
              <Space orientation="vertical" size={16} style={{ width: '100%' }}>
                <Alert
                  type="info"
                  showIcon
                  title="External REST API Base Path: /api/v1/public-api"
                  description="Authenticate using X-API-Key or Authorization: Bearer mp_live_.... Rate limits: 120 req/min per key, 600 req/min per organization. Full OpenAPI docs available at /api/docs."
                />
                <Divider titlePlacement="left">cURL Example</Divider>
                <Paragraph copyable code style={{ whiteSpace: 'pre-wrap' }}>{CURL_EXAMPLE}</Paragraph>
                <Divider titlePlacement="left">JavaScript (fetch + Idempotency-Key)</Divider>
                <Paragraph copyable code style={{ whiteSpace: 'pre-wrap' }}>{FETCH_EXAMPLE}</Paragraph>
                <Divider titlePlacement="left">Webhook HMAC-SHA256 Signature Verification</Divider>
                <Paragraph copyable code style={{ whiteSpace: 'pre-wrap' }}>{HMAC_EXAMPLE}</Paragraph>
              </Space>
            ),
          },
        ]}
      />

      <Modal
        title="Create Organization API Key"
        open={keyModalOpen}
        onCancel={() => setKeyModalOpen(false)}
        onOk={() => keyForm.submit()}
        confirmLoading={createKeyMut.isPending}
      >
        <Form form={keyForm} layout="vertical" onFinish={(vals) => createKeyMut.mutate(vals)}>
          <Form.Item name="name" label="Key Name" rules={[{ required: true, min: 2 }]}>
            <Input placeholder="e.g., CRM Sync Integration" />
          </Form.Item>
          <Form.Item name="scopes" label="Permitted Scopes" rules={[{ required: true, message: 'Select at least one scope.' }]}>
            <Checkbox.Group options={scopeOptions} />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title="Create Outbound Webhook Subscription"
        open={whModalOpen}
        onCancel={() => setWhModalOpen(false)}
        onOk={() => whForm.submit()}
        confirmLoading={createWhMut.isPending}
      >
        <Form form={whForm} layout="vertical" onFinish={(vals) => createWhMut.mutate(vals)}>
          <Form.Item name="name" label="Endpoint Name" rules={[{ required: true, min: 2 }]}>
            <Input placeholder="e.g., Zapier Lead Listener" />
          </Form.Item>
          <Form.Item name="url" label="HTTPS Endpoint URL" rules={[{ required: true, type: 'url' }]}>
            <Input placeholder="https://hooks.example.com/mailpulse" />
          </Form.Item>
          <Form.Item name="events" label="Subscribed Events" rules={[{ required: true, message: 'Select at least one event.' }]}>
            <Checkbox.Group options={eventOptions} />
          </Form.Item>
        </Form>
      </Modal>

      <Drawer
        title="Webhook Delivery History"
        open={Boolean(deliveryWebhookId)}
        onClose={() => setDeliveryWebhookId(null)}
        size={680}
      >
        <Table
          rowKey="id"
          loading={deliveriesQuery.isLoading}
          dataSource={deliveriesQuery.data?.items || []}
          locale={{ emptyText: <Empty description="No delivery attempts yet." /> }}
          columns={[
            { title: 'Event', key: 'event', render: (_, r) => <Tag>{r.event?.eventType}</Tag> },
            { title: 'Status', dataIndex: 'status', key: 'status', render: (st) => <Tag color={st === 'SUCCEEDED' ? 'success' : st === 'DEAD_LETTER' ? 'error' : 'warning'}>{st}</Tag> },
            { title: 'HTTP', dataIndex: 'lastStatusCode', key: 'lastStatusCode', render: (c) => c || '—' },
            { title: 'Attempts', key: 'attempts', render: (_, r) => `${r.attemptCount}/${r.maxAttempts}` },
            { title: 'Error', dataIndex: 'lastErrorMessage', key: 'lastErrorMessage', ellipsis: true },
            {
              title: 'Action',
              key: 'action',
              render: (_, r) =>
                r.status !== 'SUCCEEDED' ? (
                  <Button size="small" icon={<ReloadOutlined />} onClick={() => replayMut.mutate(r.id)}>Replay</Button>
                ) : null,
            },
          ]}
        />
      </Drawer>
    </Card>
  );
}
