'use client';

import { useState } from 'react';
import {
  Alert,
  App,
  Button,
  Card,
  Col,
  DatePicker,
  Empty,
  Flex,
  Modal,
  Popconfirm,
  Progress,
  Row,
  Select,
  Space,
  Statistic,
  Table,
  Tag,
  Typography,
} from 'antd';
import {
  CalendarOutlined,
  PauseCircleOutlined,
  PlayCircleOutlined,
  ReloadOutlined,
  SendOutlined,
  StopOutlined,
} from '@ant-design/icons';
import {
  useCampaignSendingStatus,
  useCancelCampaign,
  usePauseCampaign,
  useQueueCampaign,
  useResumeCampaign,
  useScheduleCampaign,
} from '@/hooks/useCampaigns';
import { COMMON_TIMEZONE_OPTIONS } from '@/features/audience/constants/audienceConstants';
import { useAuthStore } from '@/store/useAuthStore';
import { formatDateTime } from '@/utils/formatDate';
import { getUserFriendlyErrorMessage } from '@/utils/handleApiError';
import { CAMPAIGN_STATUS_META } from '../constants/campaignConstants';

export default function CampaignSendingPanel({ campaignId, campaignVersion, onStatusChange }) {
  const { notification } = App.useApp();
  const membership = useAuthStore((state) => state.membership);
  const perms = membership?.role?.permissions?.campaigns || {};
  const orgTz = membership?.organization?.timezone || 'UTC';

  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [scheduleDate, setScheduleDate] = useState(null);
  const [scheduleTz, setScheduleTz] = useState(orgTz);
  const [actionError, setActionError] = useState('');

  const { data, isFetching, refetch } = useCampaignSendingStatus(campaignId);
  const queueMutation = useQueueCampaign();
  const scheduleMutation = useScheduleCampaign();
  const pauseMutation = usePauseCampaign();
  const resumeMutation = useResumeCampaign();
  const cancelMutation = useCancelCampaign();

  const campaign = data?.campaign;
  const counts = data?.recipientCounts || {};
  const smtp = data?.smtp || {};
  const status = campaign?.status || 'DRAFT';
  const statusMeta = CAMPAIGN_STATUS_META[status] || { label: status, color: 'default' };

  const totalRecipients =
    (counts.PENDING || 0) +
    (counts.QUEUED || 0) +
    (counts.SENDING || 0) +
    (counts.SENT || 0) +
    (counts.DELIVERED || 0) +
    (counts.BOUNCED || 0) +
    (counts.COMPLAINED || 0) +
    (counts.FAILED || 0) +
    (counts.SKIPPED || 0) +
    (counts.CANCELLED || 0);
  const processed =
    (counts.SENT || 0) +
    (counts.DELIVERED || 0) +
    (counts.BOUNCED || 0) +
    (counts.COMPLAINED || 0) +
    (counts.FAILED || 0) +
    (counts.SKIPPED || 0) +
    (counts.CANCELLED || 0);
  const progressPct = totalRecipients > 0 ? Math.min(100, Math.round((processed * 100) / totalRecipients)) : 0;

  const smtpBlocked = !smtp.enabled || !smtp.configured;

  const handleAction = async (fn, successTitle) => {
    setActionError('');
    try {
      await fn();
      notification.success({ title: successTitle, placement: 'topRight' });
      refetch();
      onStatusChange?.();
    } catch (err) {
      setActionError(getUserFriendlyErrorMessage(err));
    }
  };

  const handleScheduleSubmit = async () => {
    if (!scheduleDate) {
      setActionError('Choose a future date and time to schedule.');
      return;
    }
    const localStr = scheduleDate.format('YYYY-MM-DDTHH:mm');
    await handleAction(
      async () => {
        await scheduleMutation.mutateAsync({
          campaignId,
          scheduledAt: localStr,
          timezone: scheduleTz,
          expectedVersion: campaign?.version ?? campaignVersion,
        });
        setScheduleOpen(false);
        setScheduleDate(null);
      },
      'Campaign scheduled',
    );
  };

  const eventColumns = [
    {
      title: 'Event',
      dataIndex: 'eventType',
      key: 'eventType',
      width: 130,
      render: (t) => <Tag>{t}</Tag>,
    },
    { title: 'Email', dataIndex: 'email', key: 'email', ellipsis: true },
    {
      title: 'Time',
      dataIndex: 'occurredAt',
      key: 'occurredAt',
      width: 160,
      render: (v) => formatDateTime(v, 'YYYY-MM-DD HH:mm:ss'),
    },
  ];

  return (
    <Card
      title={
        <Space wrap>
          <span>Sending Controls & Live Status</span>
          <Tag color={statusMeta.color}>{statusMeta.label}</Tag>
        </Space>
      }
      extra={
        <Button
          size="small"
          icon={<ReloadOutlined />}
          loading={isFetching}
          onClick={() => refetch()}
        >
          Refresh Status
        </Button>
      }
    >
      <Flex vertical gap="middle">
        {smtpBlocked ? (
          <Alert
            type="warning"
            showIcon
            title={smtp.enabled ? 'SMTP_NOT_CONFIGURED' : 'SMTP_DISABLED — Campaign sending is turned off'}
            description={
              smtp.enabled
                ? 'Configure SMTP_HOST and SMTP_PORT in backend/.env to connect your Postfix/OpenDKIM server.'
                : 'Real campaign sending is safely disabled (SMTP_ENABLED=false). No emails will be sent until enabled by an administrator.'
            }
          />
        ) : null}

        {actionError ? <Alert type="error" showIcon title={actionError} /> : null}

        <Space wrap>
          {perms.send && ['DRAFT', 'READY', 'SCHEDULED'].includes(status) ? (
            <Popconfirm
              title="Queue campaign for SMTP sending?"
              description="All recipients will be rechecked for fresh verification, consent, and suppression before SMTP submission."
              okText="Queue Campaign"
              disabled={smtpBlocked}
              onConfirm={() =>
                handleAction(
                  () =>
                    queueMutation.mutateAsync({
                      campaignId,
                      expectedVersion: campaign?.version ?? campaignVersion,
                    }),
                  'Campaign queued for sending',
                )
              }
            >
              <Button
                type="primary"
                icon={<SendOutlined />}
                disabled={smtpBlocked}
                loading={queueMutation.isPending}
              >
                Queue Campaign
              </Button>
            </Popconfirm>
          ) : null}

          {perms.schedule && ['DRAFT', 'READY', 'SCHEDULED'].includes(status) ? (
            <Button
              icon={<CalendarOutlined />}
              onClick={() => setScheduleOpen(true)}
            >
              Schedule
            </Button>
          ) : null}

          {perms.send && ['QUEUED', 'SENDING', 'SCHEDULED'].includes(status) ? (
            <Popconfirm
              title="Pause this campaign?"
              onConfirm={() =>
                handleAction(() => pauseMutation.mutateAsync(campaignId), 'Campaign paused')
              }
            >
              <Button icon={<PauseCircleOutlined />} loading={pauseMutation.isPending}>
                Pause
              </Button>
            </Popconfirm>
          ) : null}

          {perms.send && status === 'PAUSED' ? (
            <Button
              type="primary"
              icon={<PlayCircleOutlined />}
              disabled={smtpBlocked}
              loading={resumeMutation.isPending}
              onClick={() =>
                handleAction(() => resumeMutation.mutateAsync(campaignId), 'Campaign resumed')
              }
            >
              Resume
            </Button>
          ) : null}

          {perms.manage && !['COMPLETED', 'CANCELLED'].includes(status) ? (
            <Popconfirm
              title="Cancel this campaign?"
              description="Pending and queued recipients will be marked CANCELLED and will not be sent."
              okText="Cancel Campaign"
              okButtonProps={{ danger: true }}
              onConfirm={() =>
                handleAction(() => cancelMutation.mutateAsync(campaignId), 'Campaign cancelled')
              }
            >
              <Button danger icon={<StopOutlined />} loading={cancelMutation.isPending}>
                Cancel
              </Button>
            </Popconfirm>
          ) : null}
        </Space>

        <div>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            Database-backed Progress ({processed} / {totalRecipients} recipients processed)
          </Typography.Text>
          <Progress percent={progressPct} status={status === 'FAILED' ? 'exception' : undefined} />
        </div>

        <Row gutter={[8, 8]}>
          {[
            { title: 'Eligible', val: campaign?.eligibleCount ?? 0 },
            { title: 'Queued', val: (counts.PENDING || 0) + (counts.QUEUED || 0) },
            { title: 'Sent', val: campaign?.sentCount ?? 0 },
            { title: 'Delivered', val: campaign?.deliveredCount ?? 0 },
            { title: 'Failed', val: campaign?.failedCount ?? 0 },
            { title: 'Skipped', val: campaign?.skippedCount ?? 0 },
            { title: 'Catch-All', val: campaign?.catchAllCount ?? 0 },
          ].map((s) => (
            <Col key={s.title} xs={12} sm={8} md={6} lg={3}>
              <Card size="small">
                <Statistic title={s.title} value={s.val} styles={{ content: { fontSize: 18 } }} />
              </Card>
            </Col>
          ))}
        </Row>

        <Table
          rowKey="id"
          size="small"
          columns={eventColumns}
          dataSource={data?.recentEvents || []}
          pagination={false}
          locale={{ emptyText: <Empty description="No sending events recorded yet." /> }}
        />
      </Flex>

      <Modal
        open={scheduleOpen}
        title="Schedule Campaign"
        onCancel={() => setScheduleOpen(false)}
        onOk={handleScheduleSubmit}
        okText="Schedule"
        confirmLoading={scheduleMutation.isPending}
        destroyOnHidden
      >
        <Flex vertical gap="middle">
          <div>
            <Typography.Text strong style={{ display: 'block', marginBottom: 4 }}>
              Date & Time
            </Typography.Text>
            <DatePicker
              showTime
              value={scheduleDate}
              onChange={setScheduleDate}
              format="YYYY-MM-DD HH:mm"
              style={{ width: '100%' }}
            />
          </div>
          <div>
            <Typography.Text strong style={{ display: 'block', marginBottom: 4 }}>
              Organization Timezone (stored in UTC)
            </Typography.Text>
            <Select
              showSearch
              value={scheduleTz}
              onChange={setScheduleTz}
              style={{ width: '100%' }}
              options={COMMON_TIMEZONE_OPTIONS}
            />
          </div>
        </Flex>
      </Modal>
    </Card>
  );
}
