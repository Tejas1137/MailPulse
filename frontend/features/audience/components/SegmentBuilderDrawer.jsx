'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dayjs from 'dayjs';
import {
  Alert,
  App,
  Button,
  Card,
  Col,
  DatePicker,
  Divider,
  Drawer,
  Empty,
  Flex,
  Input,
  InputNumber,
  Row,
  Segmented,
  Select,
  Space,
  Statistic,
  Switch,
  Table,
  Tag,
  Typography,
} from 'antd';
import {
  DeleteOutlined,
  EyeOutlined,
  PlusOutlined,
  SaveOutlined,
} from '@ant-design/icons';
import {
  useCreateSegment,
  usePreviewSegment,
  useSegmentFields,
  useUpdateSegment,
} from '@/hooks/useSegments';
import { getUserFriendlyErrorMessage } from '@/utils/handleApiError';
import { ConsentStatusTag, ContactStatusTag } from './AudienceStatusTag';

const VALUELESS_OPS = new Set(['is_empty', 'is_not_empty']);

const VERIFICATION_TAG_COLORS = {
  VALID: 'success',
  CATCH_ALL: 'warning',
  INVALID: 'error',
  UNKNOWN: 'default',
  SPAMTRAP: 'volcano',
  ABUSE: 'magenta',
  DO_NOT_MAIL: 'red',
};

let rowKeyCounter = 1;
function nextKey(prefix) {
  rowKeyCounter += 1;
  return `${prefix}-${Date.now()}-${rowKeyCounter}`;
}

function makeEmptyCondition(field = 'country', operator = 'is', value = '') {
  return {
    _key: nextKey('cond'),
    field,
    operator,
    value,
  };
}

function makeEmptyGroup(matchType = 'ALL', conditions = null) {
  return {
    _key: nextKey('grp'),
    matchType,
    conditions: conditions || [makeEmptyCondition()],
  };
}

function hydrateFilterConfig(filterConfig) {
  if (!filterConfig || !Array.isArray(filterConfig.groups) || filterConfig.groups.length === 0) {
    return {
      matchType: 'ALL',
      groups: [makeEmptyGroup('ALL')],
    };
  }
  return {
    matchType: filterConfig.matchType === 'ANY' ? 'ANY' : 'ALL',
    groups: filterConfig.groups.map((g) => ({
      _key: nextKey('grp'),
      matchType: g.matchType === 'ANY' ? 'ANY' : 'ALL',
      conditions: Array.isArray(g.conditions) && g.conditions.length > 0
        ? g.conditions.map((c) => ({
            _key: nextKey('cond'),
            field: c.field || 'country',
            operator: c.operator || 'is',
            value: c.value ?? '',
          }))
        : [makeEmptyCondition()],
    })),
  };
}

function serializeCondition(cond, fieldMap) {
  const meta = fieldMap.get(cond.field);
  if (!meta) return null;
  if (VALUELESS_OPS.has(cond.operator)) {
    return { field: cond.field, operator: cond.operator };
  }
  if (cond.value === undefined || cond.value === null || cond.value === '') {
    return null;
  }
  if (meta.dataType === 'NUMBER') {
    const num = Number(cond.value);
    if (!Number.isFinite(num)) return null;
    return { field: cond.field, operator: cond.operator, value: num };
  }
  if (meta.dataType === 'DATE' && cond.operator === 'in_last_days') {
    const days = Number(cond.value);
    if (!Number.isInteger(days) || days < 1) return null;
    return { field: cond.field, operator: cond.operator, value: days };
  }
  if (meta.dataType === 'BOOLEAN') {
    if (cond.value !== true && cond.value !== false && cond.value !== 'true' && cond.value !== 'false') {
      return null;
    }
    return {
      field: cond.field,
      operator: cond.operator,
      value: cond.value === true || cond.value === 'true',
    };
  }
  return {
    field: cond.field,
    operator: cond.operator,
    value: typeof cond.value === 'string' ? cond.value.trim() : cond.value,
  };
}

function serializeFilterConfig(matchType, groups, fieldMap) {
  const outGroups = [];
  for (const group of groups) {
    const conditions = [];
    for (const cond of group.conditions) {
      const ser = serializeCondition(cond, fieldMap);
      if (!ser) return { valid: false, config: null };
      conditions.push(ser);
    }
    if (conditions.length === 0) return { valid: false, config: null };
    outGroups.push({
      matchType: group.matchType,
      conditions,
    });
  }
  if (outGroups.length === 0) return { valid: false, config: null };
  return {
    valid: true,
    config: { matchType, groups: outGroups },
  };
}

function DynamicValueInput({ meta, condition, onChange }) {
  if (!meta || VALUELESS_OPS.has(condition.operator)) {
    return (
      <Typography.Text type="secondary" style={{ fontSize: 12 }}>
        No value required
      </Typography.Text>
    );
  }

  if (meta.dataType === 'ENUM' || meta.dataType === 'NULLABLE_ENUM' || meta.dataType === 'DROPDOWN') {
    return (
      <Select
        showSearch
        placeholder="Select value"
        value={condition.value || undefined}
        onChange={(v) => onChange(v)}
        style={{ width: '100%' }}
        options={(meta.options || []).map((opt) => ({
          label: opt.label,
          value: opt.value,
        }))}
      />
    );
  }

  if (meta.dataType === 'LIST' || meta.dataType === 'TAG') {
    return (
      <Select
        showSearch
        optionFilterProp="label"
        placeholder={meta.dataType === 'LIST' ? 'Select contact list' : 'Select tag'}
        value={condition.value || undefined}
        onChange={(v) => onChange(v)}
        style={{ width: '100%' }}
        options={(meta.options || []).map((opt) => ({
          label: opt.label,
          value: opt.value,
        }))}
      />
    );
  }

  if (meta.dataType === 'BOOLEAN') {
    return (
      <Select
        placeholder="Select true / false"
        value={condition.value === true || condition.value === false ? condition.value : undefined}
        onChange={(v) => onChange(v)}
        style={{ width: '100%' }}
        options={[
          { label: 'True (Yes)', value: true },
          { label: 'False (No)', value: false },
        ]}
      />
    );
  }

  if (meta.dataType === 'NUMBER') {
    return (
      <InputNumber
        placeholder="Enter number"
        value={condition.value === '' || condition.value === null ? undefined : Number(condition.value)}
        onChange={(v) => onChange(v === null ? '' : v)}
        style={{ width: '100%' }}
      />
    );
  }

  if (meta.dataType === 'DATE') {
    if (condition.operator === 'in_last_days') {
      return (
        <InputNumber
          min={1}
          max={3650}
          precision={0}
          placeholder="Days (e.g. 30)"
          value={condition.value === '' || condition.value === null ? undefined : Number(condition.value)}
          onChange={(v) => onChange(v === null ? '' : v)}
          style={{ width: '100%' }}
        />
      );
    }
    const parsedDate =
      typeof condition.value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(condition.value)
        ? dayjs(condition.value.slice(0, 10))
        : null;
    return (
      <DatePicker
        value={parsedDate && parsedDate.isValid() ? parsedDate : null}
        onChange={(d) => onChange(d ? d.format('YYYY-MM-DD') : '')}
        format="YYYY-MM-DD"
        style={{ width: '100%' }}
      />
    );
  }

  return (
    <Input
      placeholder="Enter value..."
      value={typeof condition.value === 'string' ? condition.value : String(condition.value ?? '')}
      onChange={(e) => onChange(e.target.value)}
      maxLength={255}
    />
  );
}

export default function SegmentBuilderDrawer({
  open,
  segment = null,
  onClose,
  onSaved,
}) {
  const { notification } = App.useApp();
  const isEdit = Boolean(segment?.id);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [rootMatchType, setRootMatchType] = useState('ALL');
  const [groups, setGroups] = useState(() => [makeEmptyGroup('ALL')]);
  const [eligibleOnly, setEligibleOnly] = useState(false);
  const [previewPage, setPreviewPage] = useState(1);
  const [previewData, setPreviewData] = useState(null);
  const [previewError, setPreviewError] = useState('');
  const [saveError, setSaveError] = useState('');

  const { data: fieldMetadata, isLoading: fieldsLoading } = useSegmentFields({
    enabled: open,
  });
  const previewMutation = usePreviewSegment();
  const createMutation = useCreateSegment();
  const updateMutation = useUpdateSegment();

  const requestSeqRef = useRef(0);

  const fieldMap = useMemo(() => {
    const map = new Map();
    for (const f of fieldMetadata?.fields || []) {
      map.set(f.key, f);
    }
    return map;
  }, [fieldMetadata]);

  const groupedFieldOptions = useMemo(() => {
    const buckets = new Map();
    for (const f of fieldMetadata?.fields || []) {
      const cat = f.category || 'Other';
      if (!buckets.has(cat)) buckets.set(cat, []);
      buckets.get(cat).push({ label: f.label, value: f.key });
    }
    return Array.from(buckets.entries()).map(([label, options]) => ({ label, options }));
  }, [fieldMetadata]);

  useEffect(() => {
    if (!open) return;
    setSaveError('');
    setPreviewError('');
    setPreviewData(null);
    setPreviewPage(1);
    setEligibleOnly(false);

    if (segment) {
      setName(segment.name || '');
      setDescription(segment.description || '');
      const hydrated = hydrateFilterConfig(segment.filterConfig);
      setRootMatchType(segment.matchType || hydrated.matchType);
      setGroups(hydrated.groups);
    } else {
      setName('');
      setDescription('');
      setRootMatchType('ALL');
      setGroups([
        makeEmptyGroup('ALL', [
          makeEmptyCondition('country', 'is', ''),
        ]),
      ]);
    }
  }, [open, segment]);

  const runPreview = useCallback(
    async (targetPage = 1, targetEligibleOnly = eligibleOnly) => {
      if (fieldMap.size === 0) return;
      const { valid, config } = serializeFilterConfig(rootMatchType, groups, fieldMap);
      if (!valid) {
        setPreviewData(null);
        setPreviewError('');
        return;
      }

      const seq = requestSeqRef.current + 1;
      requestSeqRef.current = seq;
      setPreviewError('');

      try {
        const result = await previewMutation.mutateAsync({
          filterConfig: config,
          page: targetPage,
          limit: 10,
          eligibleOnly: targetEligibleOnly,
          includeCatchAll: true,
        });
        if (requestSeqRef.current === seq) {
          setPreviewData(result);
        }
      } catch (err) {
        if (requestSeqRef.current === seq) {
          setPreviewData(null);
          setPreviewError(
            getUserFriendlyErrorMessage(err, 'Could not preview matching contacts.'),
          );
        }
      }
    },
    [eligibleOnly, fieldMap, groups, previewMutation, rootMatchType],
  );

  // Debounced live preview whenever rules change.
  useEffect(() => {
    if (!open || fieldMap.size === 0) return;
    const { valid } = serializeFilterConfig(rootMatchType, groups, fieldMap);
    if (!valid) {
      setPreviewData(null);
      return;
    }
    const timer = setTimeout(() => {
      setPreviewPage(1);
      runPreview(1, eligibleOnly);
    }, 550);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, rootMatchType, groups, eligibleOnly, fieldMap.size]);

  const handleFieldChange = (groupKey, condKey, nextField) => {
    const meta = fieldMap.get(nextField);
    const defaultOp = meta?.operators?.[0]?.value || 'is';
    setGroups((prev) =>
      prev.map((g) =>
        g._key !== groupKey
          ? g
          : {
              ...g,
              conditions: g.conditions.map((c) =>
                c._key !== condKey ? c : { ...c, field: nextField, operator: defaultOp, value: '' },
              ),
            },
      ),
    );
  };

  const handleOperatorChange = (groupKey, condKey, nextOp) => {
    setGroups((prev) =>
      prev.map((g) =>
        g._key !== groupKey
          ? g
          : {
              ...g,
              conditions: g.conditions.map((c) =>
                c._key !== condKey
                  ? c
                  : {
                      ...c,
                      operator: nextOp,
                      value: VALUELESS_OPS.has(nextOp) ? null : c.operator === 'in_last_days' || nextOp === 'in_last_days' ? '' : c.value,
                    },
              ),
            },
      ),
    );
  };

  const handleValueChange = (groupKey, condKey, nextValue) => {
    setGroups((prev) =>
      prev.map((g) =>
        g._key !== groupKey
          ? g
          : {
              ...g,
              conditions: g.conditions.map((c) =>
                c._key !== condKey ? c : { ...c, value: nextValue },
              ),
            },
      ),
    );
  };

  const handleAddCondition = (groupKey) => {
    const defaultField = fieldMetadata?.fields?.[0]?.key || 'country';
    const defaultOp = fieldMap.get(defaultField)?.operators?.[0]?.value || 'is';
    setGroups((prev) =>
      prev.map((g) =>
        g._key !== groupKey
          ? g
          : {
              ...g,
              conditions: [...g.conditions, makeEmptyCondition(defaultField, defaultOp, '')],
            },
      ),
    );
  };

  const handleRemoveCondition = (groupKey, condKey) => {
    setGroups((prev) =>
      prev.map((g) => {
        if (g._key !== groupKey) return g;
        if (g.conditions.length <= 1) return g;
        return {
          ...g,
          conditions: g.conditions.filter((c) => c._key !== condKey),
        };
      }),
    );
  };

  const handleGroupMatchChange = (groupKey, nextMatchType) => {
    setGroups((prev) =>
      prev.map((g) => (g._key !== groupKey ? g : { ...g, matchType: nextMatchType })),
    );
  };

  const handleAddGroup = () => {
    if (groups.length >= 5) return;
    setGroups((prev) => [...prev, makeEmptyGroup('ALL')]);
  };

  const handleRemoveGroup = (groupKey) => {
    if (groups.length <= 1) return;
    setGroups((prev) => prev.filter((g) => g._key !== groupKey));
  };

  const totalConditionsCount = groups.reduce((sum, g) => sum + g.conditions.length, 0);

  const handleSave = async () => {
    setSaveError('');
    if (!name.trim()) {
      setSaveError('Enter a segment name.');
      return;
    }
    const { valid, config } = serializeFilterConfig(rootMatchType, groups, fieldMap);
    if (!valid) {
      setSaveError('Complete all condition fields, operators, and values before saving.');
      return;
    }

    const payload = {
      name: name.trim(),
      description: description.trim() || null,
      matchType: rootMatchType,
      filterConfig: config,
    };

    try {
      const saved = isEdit
        ? await updateMutation.mutateAsync({ segmentId: segment.id, payload })
        : await createMutation.mutateAsync(payload);

      notification.success({
        title: isEdit ? 'Segment updated' : 'Segment created',
        description: `"${saved?.name || payload.name}" saved with ${saved?.counts?.totalCount ?? saved?.cachedCount ?? 0} matching contact(s).`,
        placement: 'topRight',
      });
      onSaved?.(saved);
      onClose?.();
    } catch (err) {
      setSaveError(getUserFriendlyErrorMessage(err, 'Could not save this segment.'));
    }
  };

  const previewColumns = [
    {
      title: 'Email',
      dataIndex: 'email',
      key: 'email',
      ellipsis: true,
    },
    {
      title: 'Name',
      key: 'name',
      render: (_, r) => [r.firstName, r.lastName].filter(Boolean).join(' ') || '—',
    },
    {
      title: 'Company',
      dataIndex: 'company',
      key: 'company',
      ellipsis: true,
      render: (v) => v || '—',
    },
    {
      title: 'Location',
      key: 'location',
      render: (_, r) => [r.city, r.state, r.country].filter(Boolean).join(', ') || '—',
    },
    {
      title: 'Status',
      dataIndex: 'status',
      key: 'status',
      width: 120,
      render: (v) => <ContactStatusTag status={v} />,
    },
    {
      title: 'Consent',
      dataIndex: 'consentStatus',
      key: 'consentStatus',
      width: 110,
      render: (v) => <ConsentStatusTag status={v} />,
    },
    {
      title: 'Verification',
      dataIndex: 'verificationStatus',
      key: 'verificationStatus',
      width: 130,
      render: (v) =>
        v ? (
          <Tag color={VERIFICATION_TAG_COLORS[v] || 'default'}>{v}</Tag>
        ) : (
          <Tag>UNVERIFIED</Tag>
        ),
    },
  ];

  const isSaving = createMutation.isPending || updateMutation.isPending;
  const counts = previewData?.counts || null;

  return (
    <Drawer
      open={open}
      title={isEdit ? 'Edit Audience Segment' : 'Create Audience Segment'}
      size={1040}
      onClose={onClose}
      destroyOnHidden
      extra={
        <Space>
          <Button onClick={onClose} disabled={isSaving}>
            Cancel
          </Button>
          <Button
            icon={<EyeOutlined />}
            loading={previewMutation.isPending}
            onClick={() => runPreview(1, eligibleOnly)}
          >
            Live Preview
          </Button>
          <Button
            type="primary"
            icon={<SaveOutlined />}
            loading={isSaving}
            onClick={handleSave}
          >
            {isEdit ? 'Save Changes' : 'Create Segment'}
          </Button>
        </Space>
      }
    >
      <Flex vertical gap="large">
        {saveError ? <Alert type="error" showIcon title={saveError} /> : null}

        <Row gutter={[16, 12]}>
          <Col xs={24} md={10}>
            <Typography.Text strong style={{ display: 'block', marginBottom: 4 }}>
              Segment Name *
            </Typography.Text>
            <Input
              placeholder="e.g. India Verified Tech Decision Makers"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={150}
            />
          </Col>
          <Col xs={24} md={14}>
            <Typography.Text strong style={{ display: 'block', marginBottom: 4 }}>
              Description
            </Typography.Text>
            <Input
              placeholder="Optional description of who belongs in this segment"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={500}
            />
          </Col>
        </Row>

        <Card
          size="small"
          title="Filter Rules"
          extra={
            <Space wrap>
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                Match groups:
              </Typography.Text>
              <Segmented
                size="small"
                value={rootMatchType}
                onChange={setRootMatchType}
                options={[
                  { label: 'ALL (AND)', value: 'ALL' },
                  { label: 'ANY (OR)', value: 'ANY' },
                ]}
              />
            </Space>
          }
        >
          <Flex vertical gap="middle">
            {fieldMetadata && !fieldMetadata.engagementAvailable ? (
              <Alert
                type="info"
                showIcon
                title="Engagement filters coming with Campaigns"
                description={fieldMetadata.engagementNotice}
              />
            ) : null}

            {groups.map((group, gIdx) => (
              <Card
                key={group._key}
                size="small"
                type="inner"
                title={
                  <Space wrap>
                    <Typography.Text strong>Group {gIdx + 1}</Typography.Text>
                    <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                      Match:
                    </Typography.Text>
                    <Segmented
                      size="small"
                      value={group.matchType}
                      onChange={(val) => handleGroupMatchChange(group._key, val)}
                      options={[
                        { label: 'ALL (AND)', value: 'ALL' },
                        { label: 'ANY (OR)', value: 'ANY' },
                      ]}
                    />
                  </Space>
                }
                extra={
                  groups.length > 1 ? (
                    <Button
                      size="small"
                      type="text"
                      danger
                      icon={<DeleteOutlined />}
                      onClick={() => handleRemoveGroup(group._key)}
                    >
                      Remove Group
                    </Button>
                  ) : null
                }
              >
                <Flex vertical gap="small">
                  {group.conditions.map((cond, cIdx) => {
                    const meta = fieldMap.get(cond.field);
                    const opOptions = meta?.operators || [];
                    return (
                      <Row key={cond._key} gutter={[8, 8]} align="middle">
                        <Col xs={24} md={7}>
                          <Select
                            showSearch
                            optionFilterProp="label"
                            loading={fieldsLoading}
                            placeholder="Select field"
                            value={cond.field}
                            onChange={(val) => handleFieldChange(group._key, cond._key, val)}
                            style={{ width: '100%' }}
                            options={groupedFieldOptions}
                          />
                        </Col>
                        <Col xs={24} md={6}>
                          <Select
                            placeholder="Operator"
                            value={cond.operator}
                            onChange={(val) => handleOperatorChange(group._key, cond._key, val)}
                            style={{ width: '100%' }}
                            options={opOptions}
                          />
                        </Col>
                        <Col xs={20} md={9}>
                          <DynamicValueInput
                            meta={meta}
                            condition={cond}
                            onChange={(val) => handleValueChange(group._key, cond._key, val)}
                          />
                        </Col>
                        <Col xs={4} md={2} style={{ textAlign: 'right' }}>
                          <Button
                            size="small"
                            type="text"
                            danger
                            disabled={group.conditions.length <= 1}
                            icon={<DeleteOutlined />}
                            onClick={() => handleRemoveCondition(group._key, cond._key)}
                            aria-label={`Remove condition ${cIdx + 1}`}
                          />
                        </Col>
                      </Row>
                    );
                  })}

                  <div>
                    <Button
                      size="small"
                      type="dashed"
                      icon={<PlusOutlined />}
                      disabled={group.conditions.length >= 20 || totalConditionsCount >= 50}
                      onClick={() => handleAddCondition(group._key)}
                    >
                      Add Condition
                    </Button>
                  </div>
                </Flex>
              </Card>
            ))}

            <Flex justify="space-between" align="center" wrap="wrap" gap="small">
              <Button
                icon={<PlusOutlined />}
                disabled={groups.length >= 5 || totalConditionsCount >= 50}
                onClick={handleAddGroup}
              >
                Add Condition Group
              </Button>
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                {groups.length}/5 groups · {totalConditionsCount}/50 conditions
              </Typography.Text>
            </Flex>
          </Flex>
        </Card>

        <Divider style={{ margin: '4px 0' }} />

        <Card
          size="small"
          title="Live Preview & Campaign Eligibility"
          extra={
            <Space>
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                Campaign eligible only
              </Typography.Text>
              <Switch
                size="small"
                checked={eligibleOnly}
                onChange={(checked) => {
                  setEligibleOnly(checked);
                  setPreviewPage(1);
                }}
              />
            </Space>
          }
        >
          <Flex vertical gap="middle">
            {previewError ? <Alert type="error" showIcon title={previewError} /> : null}

            <Row gutter={[12, 12]}>
              <Col xs={12} md={6}>
                <Card size="small">
                  <Statistic title="Total Matching" value={counts?.totalCount ?? 0} />
                </Card>
              </Col>
              <Col xs={12} md={6}>
                <Card size="small">
                  <Statistic
                    title="Campaign Eligible"
                    value={counts?.eligibleCount ?? 0}
                    styles={{ content: { color: '#389e0d' } }}
                  />
                </Card>
              </Col>
              <Col xs={12} md={6}>
                <Card size="small">
                  <Statistic
                    title="Catch-All (Risk)"
                    value={counts?.eligibleCatchAllCount ?? 0}
                    styles={{ content: { color: '#d48806' } }}
                  />
                </Card>
              </Col>
              <Col xs={12} md={6}>
                <Card size="small">
                  <Statistic
                    title="Excluded"
                    value={counts?.excludedCount ?? 0}
                    styles={{ content: { color: '#cf1322' } }}
                  />
                </Card>
              </Col>
            </Row>

            {counts?.eligibleCatchAllCount > 0 ? (
              <Alert
                type="warning"
                showIcon
                title={`${counts.eligibleCatchAllCount} campaign-eligible contact(s) use catch-all domains`}
                description="Catch-all servers accept all addresses and carry higher bounce risk. They are counted separately from strictly VALID addresses."
              />
            ) : null}

            <Table
              rowKey="id"
              size="small"
              loading={previewMutation.isPending}
              columns={previewColumns}
              dataSource={previewData?.items || []}
              scroll={{ x: 760 }}
              pagination={{
                current: previewData?.pagination?.page || previewPage,
                pageSize: previewData?.pagination?.limit || 10,
                total: previewData?.pagination?.total || 0,
                onChange: (p) => {
                  setPreviewPage(p);
                  runPreview(p, eligibleOnly);
                },
              }}
              locale={{
                emptyText: (
                  <Empty description="Complete your filter rules or click Live Preview to see matching contacts." />
                ),
              }}
            />
          </Flex>
        </Card>
      </Flex>
    </Drawer>
  );
}
