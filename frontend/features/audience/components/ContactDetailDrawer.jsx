'use client';

import { useState } from 'react';
import {
  Alert,
  App,
  Button,
  Descriptions,
  Divider,
  Drawer,
  Empty,
  Flex,
  Select,
  Skeleton,
  Space,
  Tag,
  Timeline,
  Typography,
} from 'antd';
import {
  EditOutlined,
  PlusOutlined,
  TagsOutlined,
  UnorderedListOutlined,
} from '@ant-design/icons';
import {
  useAssignContactsToList,
  useAssignTagsToContact,
  useContactDetail,
  useContactLists,
  useCustomFieldsList,
  useRemoveContactFromList,
  useRemoveTagFromContact,
  useTagsList,
} from '@/hooks/useAudience';
import { useContactActivity } from '@/hooks/useCampaigns';
import { formatDateTime } from '@/utils/formatDate';
import { getUserFriendlyErrorMessage } from '@/utils/handleApiError';
import { ConsentStatusTag, ContactStatusTag } from './AudienceStatusTag';

export default function ContactDetailDrawer({
  open,
  contactId,
  permissions,
  onClose,
  onEdit,
}) {
  const { notification } = App.useApp();
  const [selectedListId, setSelectedListId] = useState(null);
  const [selectedTagId, setSelectedTagId] = useState(null);

  const {
    data: contact,
    isLoading,
    isError,
    error,
    refetch,
  } = useContactDetail(contactId, { enabled: open && Boolean(contactId) });
  const { data: activityData } = useContactActivity(
    contactId,
    { page: 1, limit: 15 },
    { enabled: open && Boolean(contactId) },
  );

  const { data: listsData } = useContactLists({ page: 1, limit: 100 }, { enabled: open });
  const { data: tagsData } = useTagsList({ enabled: open });
  const { data: customFieldsData } = useCustomFieldsList({ enabled: open });

  const assignListMutation = useAssignContactsToList();
  const removeListMutation = useRemoveContactFromList();
  const assignTagMutation = useAssignTagsToContact();
  const removeTagMutation = useRemoveTagFromContact();

  const assignedLists = contact?.lists || [];
  const assignedTags = contact?.tags || [];
  const assignedListIds = new Set(assignedLists.map((l) => l.id));
  const assignedTagIds = new Set(assignedTags.map((t) => t.id));

  const availableLists = (listsData?.items || []).filter((l) => !assignedListIds.has(l.id));
  const availableTags = (tagsData?.items || []).filter((t) => !assignedTagIds.has(t.id));
  const definitions = customFieldsData?.items || [];

  const handleAddToList = async () => {
    if (!selectedListId || !contact?.id) return;
    try {
      const res = await assignListMutation.mutateAsync({ listId: selectedListId, contactId: contact.id });
      setSelectedListId(null);
      refetch();
      if (Array.isArray(res?.warnings) && res.warnings.length > 0) {
        notification.warning({
          title: 'Added to list (Catch-All Risk)',
          description: res.warnings[0].message,
          placement: 'topRight',
        });
      } else {
        notification.success({
          title: 'Added to list',
          description: 'Contact was assigned to the selected list.',
          placement: 'topRight',
        });
      }
    } catch (err) {
      notification.error({
        title: 'Could not add to list',
        description: getUserFriendlyErrorMessage(err),
        placement: 'topRight',
      });
    }
  };

  const handleRemoveFromList = async (listId) => {
    if (!contact?.id) return;
    try {
      await removeListMutation.mutateAsync({ listId, contactId: contact.id });
      refetch();
      notification.success({
        title: 'Removed from list',
        placement: 'topRight',
      });
    } catch (err) {
      notification.error({
        title: 'Could not remove from list',
        description: getUserFriendlyErrorMessage(err),
        placement: 'topRight',
      });
    }
  };

  const handleAddTag = async () => {
    if (!selectedTagId || !contact?.id) return;
    try {
      await assignTagMutation.mutateAsync({ contactId: contact.id, tagId: selectedTagId });
      setSelectedTagId(null);
      notification.success({
        title: 'Tag assigned',
        placement: 'topRight',
      });
    } catch (err) {
      notification.error({
        title: 'Could not assign tag',
        description: getUserFriendlyErrorMessage(err),
        placement: 'topRight',
      });
    }
  };

  const handleRemoveTag = async (tagId) => {
    if (!contact?.id) return;
    try {
      await removeTagMutation.mutateAsync({ contactId: contact.id, tagId });
      notification.success({
        title: 'Tag removed',
        placement: 'topRight',
      });
    } catch (err) {
      notification.error({
        title: 'Could not remove tag',
        description: getUserFriendlyErrorMessage(err),
        placement: 'topRight',
      });
    }
  };

  const customFieldEntries =
    contact?.customFields && typeof contact.customFields === 'object'
      ? Object.entries(contact.customFields)
      : [];

  return (
    <Drawer
      open={open}
      title="Contact Details"
      size={560}
      onClose={onClose}
      destroyOnHidden
      extra={
        contact && permissions?.canUpdateContacts ? (
          <Button type="primary" icon={<EditOutlined />} onClick={() => onEdit?.(contact)}>
            Edit Contact
          </Button>
        ) : null
      }
    >
      {isLoading ? (
        <Skeleton active paragraph={{ rows: 8 }} />
      ) : isError ? (
        <Alert
          type="error"
          showIcon
          title="Could not load contact"
          description={getUserFriendlyErrorMessage(error)}
          action={
            <Button size="small" danger onClick={() => refetch()}>
              Retry
            </Button>
          }
        />
      ) : !contact ? (
        <Empty description="Contact not found." />
      ) : (
        <Flex vertical gap="middle">
          <Flex vertical gap={4}>
            <Typography.Title level={4} style={{ margin: 0 }}>
              {[contact.firstName, contact.lastName].filter(Boolean).join(' ') || contact.email}
            </Typography.Title>
            <Typography.Text type="secondary">{contact.email}</Typography.Text>
            <Space size="small" wrap style={{ marginTop: 4 }}>
              <ContactStatusTag status={contact.status} />
              <ConsentStatusTag status={contact.consentStatus} />
            </Space>
          </Flex>

          <Descriptions bordered column={1} size="small">
            <Descriptions.Item label="Email">{contact.email}</Descriptions.Item>
            <Descriptions.Item label="Phone">{contact.phone || '—'}</Descriptions.Item>
            <Descriptions.Item label="Company">{contact.company || '—'}</Descriptions.Item>
            <Descriptions.Item label="Job Title">{contact.jobTitle || '—'}</Descriptions.Item>
            <Descriptions.Item label="Country">{contact.country || '—'}</Descriptions.Item>
            <Descriptions.Item label="Timezone">{contact.timezone || '—'}</Descriptions.Item>
            <Descriptions.Item label="Consent Source">
              {contact.consentSource || '—'}
            </Descriptions.Item>
            <Descriptions.Item label="Consented At">
              {contact.consentedAt ? formatDateTime(contact.consentedAt) : '—'}
            </Descriptions.Item>
            <Descriptions.Item label="Consent Updated">
              {contact.consentUpdatedAt ? formatDateTime(contact.consentUpdatedAt) : '—'}
            </Descriptions.Item>
            <Descriptions.Item label="Created">
              {formatDateTime(contact.createdAt)}
            </Descriptions.Item>
          </Descriptions>

          <Divider style={{ margin: '4px 0' }} />

          <Flex vertical gap="small">
            <Space>
              <UnorderedListOutlined />
              <Typography.Text strong>Assigned Lists ({assignedLists.length})</Typography.Text>
            </Space>
            {assignedLists.length === 0 ? (
              <Typography.Text type="secondary">Not assigned to any list yet.</Typography.Text>
            ) : (
              <Space wrap>
                {assignedLists.map((list) => (
                  <Tag
                    key={list.id}
                    closable={Boolean(permissions?.canManageLists)}
                    onClose={(e) => {
                      e.preventDefault();
                      handleRemoveFromList(list.id);
                    }}
                  >
                    {list.name}
                  </Tag>
                ))}
              </Space>
            )}
            {permissions?.canManageLists ? (
              <Flex gap="small">
                <Select
                  style={{ flex: 1 }}
                  placeholder="Add to contact list..."
                  value={selectedListId}
                  onChange={setSelectedListId}
                  options={availableLists.map((l) => ({ label: l.name, value: l.id }))}
                  allowClear
                  showSearch
                  optionFilterProp="label"
                />
                <Button
                  icon={<PlusOutlined />}
                  disabled={!selectedListId}
                  loading={assignListMutation.isPending}
                  onClick={handleAddToList}
                >
                  Add
                </Button>
              </Flex>
            ) : null}
          </Flex>

          <Divider style={{ margin: '4px 0' }} />

          <Flex vertical gap="small">
            <Space>
              <TagsOutlined />
              <Typography.Text strong>Assigned Tags ({assignedTags.length})</Typography.Text>
            </Space>
            {assignedTags.length === 0 ? (
              <Typography.Text type="secondary">No tags assigned yet.</Typography.Text>
            ) : (
              <Space wrap>
                {assignedTags.map((tag) => (
                  <Tag
                    key={tag.id}
                    color={tag.color || '#4F46E5'}
                    closable={Boolean(permissions?.canManageTags)}
                    onClose={(e) => {
                      e.preventDefault();
                      handleRemoveTag(tag.id);
                    }}
                  >
                    {tag.name}
                  </Tag>
                ))}
              </Space>
            )}
            {permissions?.canManageTags ? (
              <Flex gap="small">
                <Select
                  style={{ flex: 1 }}
                  placeholder="Assign a tag..."
                  value={selectedTagId}
                  onChange={setSelectedTagId}
                  options={availableTags.map((t) => ({ label: t.name, value: t.id }))}
                  allowClear
                  showSearch
                  optionFilterProp="label"
                />
                <Button
                  icon={<PlusOutlined />}
                  disabled={!selectedTagId}
                  loading={assignTagMutation.isPending}
                  onClick={handleAddTag}
                >
                  Add
                </Button>
              </Flex>
            ) : null}
          </Flex>

          <Divider style={{ margin: '4px 0' }} />

          <Flex vertical gap="small">
            <Typography.Text strong>Custom Fields</Typography.Text>
            {customFieldEntries.length === 0 ? (
              <Typography.Text type="secondary">No custom field values stored.</Typography.Text>
            ) : (
              <Descriptions bordered column={1} size="small">
                {customFieldEntries.map(([key, value]) => {
                  const def = definitions.find((d) => d.key === key);
                  const displayValue =
                    value === null || value === undefined
                      ? '—'
                      : typeof value === 'boolean'
                        ? value
                          ? 'Yes'
                          : 'No'
                        : String(value);
                  return (
                    <Descriptions.Item key={key} label={def?.name || key}>
                      {displayValue}
                    </Descriptions.Item>
                  );
                })}
              </Descriptions>
            )}
          </Flex>

          <Divider style={{ margin: '4px 0' }} />

          <Flex vertical gap="small">
            <Typography.Text strong>Contact Activity Timeline</Typography.Text>
            {(() => {
              const timelineEntries = [];

              if (activityData?.suppressionRecord) {
                const sr = activityData.suppressionRecord;
                timelineEntries.push({
                  key: `supp_${sr.createdAt}`,
                  ts: new Date(sr.createdAt).getTime(),
                  tagColor: 'error',
                  tagLabel: `SUPPRESSED (${sr.reason})`,
                  title: `Added via ${sr.source}`,
                  note: 'Blocked from marketing sends.',
                  at: sr.createdAt,
                });
              }

              if (activityData?.verificationRecord) {
                const vr = activityData.verificationRecord;
                timelineEntries.push({
                  key: `ver_${vr.verifiedAt}`,
                  ts: new Date(vr.verifiedAt).getTime(),
                  tagColor:
                    vr.status === 'VALID'
                      ? 'success'
                      : vr.status === 'CATCH_ALL'
                        ? 'gold'
                        : 'error',
                  tagLabel: `EMAIL VERIFIED: ${vr.status}`,
                  title: `Provider: ${vr.provider || 'verifier'}`,
                  note:
                    vr.subStatus && vr.subStatus !== 'NONE'
                      ? `Sub-status: ${vr.subStatus}`
                      : 'Independent from marketing consent.',
                  at: vr.verifiedAt,
                });
              }

              for (const sub of activityData?.formSubmissions || []) {
                timelineEntries.push({
                  key: `form_${sub.id}`,
                  ts: new Date(sub.submittedAt).getTime(),
                  tagColor:
                    sub.status === 'ACCEPTED'
                      ? 'blue'
                      : sub.status === 'PENDING_VERIFICATION'
                        ? 'processing'
                        : 'warning',
                  tagLabel: `FORM: ${sub.status}`,
                  title: sub.formName,
                  note: `List Added: ${sub.listAdded ? 'Yes' : 'No'} · Consent: ${sub.consentGranted ? 'GRANTED' : 'Not granted'}`,
                  at: sub.submittedAt,
                });
              }

              for (const oi of activityData?.optInConfirmations || []) {
                const tsVal = oi.confirmedAt || oi.createdAt;
                timelineEntries.push({
                  key: `oi_${oi.id}`,
                  ts: new Date(tsVal).getTime(),
                  tagColor:
                    oi.status === 'CONFIRMED'
                      ? 'success'
                      : oi.status === 'PENDING'
                        ? 'gold'
                        : 'error',
                  tagLabel:
                    oi.status === 'CONFIRMED'
                      ? 'OPT-IN CONFIRMED'
                      : oi.status === 'PENDING'
                        ? 'OPT-IN PENDING'
                        : `OPT-IN ${oi.status}`,
                  title: `Source: ${oi.consentSource}`,
                  note:
                    oi.status === 'PENDING' && !oi.emailDispatched
                      ? 'Confirmation email not dispatched while SMTP_ENABLED=false.'
                      : null,
                  at: tsVal,
                });
              }

              for (const ev of activityData?.items || []) {
                const isSent = ev.eventType === 'SENT';
                timelineEntries.push({
                  key: `camp_${ev.id}`,
                  ts: new Date(ev.occurredAt).getTime(),
                  tagColor:
                    ev.eventType === 'DELIVERED' || ev.eventType === 'CLICKED'
                      ? 'success'
                      : ev.eventType === 'BOUNCED' || ev.eventType === 'COMPLAINED' || ev.eventType === 'FAILED'
                        ? 'error'
                        : ev.eventType === 'UNSUBSCRIBED'
                          ? 'volcano'
                          : 'default',
                  tagLabel: isSent ? 'ACCEPTED BY SMTP' : ev.eventType,
                  title: ev.campaignName,
                  note: isSent
                    ? 'Accepted by SMTP relay (not confirmed delivered).'
                    : ev.bounceType
                      ? `Bounce type: ${ev.bounceType}`
                      : null,
                  at: ev.occurredAt,
                });
              }

              timelineEntries.sort((a, b) => (b.ts || 0) - (a.ts || 0));

              if (timelineEntries.length === 0) {
                return (
                  <Typography.Text type="secondary">
                    No campaign, form, verification, opt-in, or suppression events recorded yet.
                  </Typography.Text>
                );
              }

              return (
                <Timeline
                  items={timelineEntries.map((entry) => ({
                    key: entry.key,
                    content: (
                      <Flex vertical gap={2}>
                        <Space size={6} wrap>
                          <Tag color={entry.tagColor}>{entry.tagLabel}</Tag>
                          <Typography.Text strong style={{ fontSize: 12 }}>
                            {entry.title}
                          </Typography.Text>
                        </Space>
                        {entry.note ? (
                          <Typography.Text type="secondary" style={{ fontSize: 11 }}>
                            {entry.note}
                          </Typography.Text>
                        ) : null}
                        <Typography.Text type="secondary" style={{ fontSize: 11 }}>
                          {formatDateTime(entry.at, 'YYYY-MM-DD HH:mm:ss')} UTC
                        </Typography.Text>
                      </Flex>
                    ),
                  }))}
                />
              );
            })()}
          </Flex>
        </Flex>
      )}
    </Drawer>
  );
}
