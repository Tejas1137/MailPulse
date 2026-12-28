'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Alert,
  Button,
  Card,
  Col,
  Divider,
  Drawer,
  Empty,
  Form,
  Input,
  InputNumber,
  Popconfirm,
  Row,
  Select,
  Space,
  Spin,
  Switch,
  Table,
  Tabs,
  Tag,
  Typography,
  message,
} from 'antd';
import {
  ArrowDownOutlined,
  ArrowLeftOutlined,
  BranchesOutlined,
  CheckCircleOutlined,
  ClockCircleOutlined,
  DeleteOutlined,
  EyeOutlined,
  MailOutlined,
  PauseCircleOutlined,
  PlayCircleOutlined,
  PlusOutlined,
  SaveOutlined,
  SettingOutlined,
  StopOutlined,
  TagsOutlined,
  ThunderboltOutlined,
  UserOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import { ROUTES } from '@/constants/routes';
import {
  useAutomationDetail,
  useAutomationExecutions,
  useAutomationMetadata,
  useCancelAutomation,
  useCreateAutomation,
  usePauseAutomation,
  usePublishAutomation,
  useResumeAutomation,
  useUpdateAutomation,
  useValidateAutomation,
} from '@/hooks/useAutomations';
import {
  ExecutionStatusTag,
  NODE_TYPE_COLORS,
  SUBTYPE_LABELS,
  TRIGGER_LABELS,
  WorkflowStatusTag,
} from './AutomationStatusTag';
import ExecutionDetailDrawer from './ExecutionDetailDrawer';

const { Title, Text } = Typography;

function makeNodeKey(prefix) {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

function getNodeIcon(node) {
  if (node.nodeType === 'TRIGGER') return <ThunderboltOutlined />;
  if (node.nodeType === 'CONDITION') return <BranchesOutlined />;
  if (node.nodeType === 'WAIT') return <ClockCircleOutlined />;
  if (node.subType === 'SEND_EMAIL') return <MailOutlined />;
  if (node.subType === 'UPDATE_CONTACT') return <UserOutlined />;
  return <TagsOutlined />;
}

function describeNode(node, resources = {}) {
  const cfg = node.config || {};
  if (node.nodeType === 'TRIGGER') {
    if (node.subType === 'CONTACT_ADDED_TO_LIST') {
      const list = (resources.lists || []).find((l) => l.id === cfg.listId);
      return list ? `List: ${list.name}` : 'Select a contact list';
    }
    if (node.subType === 'CONTACT_TAG_ADDED') {
      const tag = (resources.tags || []).find((t) => t.id === cfg.tagId);
      return tag ? `Tag: ${tag.name}` : 'Select a tag';
    }
    if (node.subType === 'FORM_SUBMITTED') {
      const form = (resources.forms || []).find((f) => f.id === cfg.formId);
      return form ? `Form: ${form.name}` : 'Select a signup form';
    }
    return TRIGGER_LABELS[node.subType] || node.subType;
  }
  if (node.nodeType === 'WAIT') {
    return `Wait ${cfg.duration || 1} ${(cfg.unit || 'HOURS').toLowerCase()}`;
  }
  if (node.nodeType === 'CONDITION') {
    const count = Array.isArray(cfg.rules) ? cfg.rules.length : 0;
    return `Match ${cfg.matchType || 'ALL'} of ${count} rule(s)`;
  }
  if (node.subType === 'ADD_TAG' || node.subType === 'REMOVE_TAG') {
    const tag = (resources.tags || []).find((t) => t.id === cfg.tagId);
    return tag ? `Tag: ${tag.name}` : 'Select a tag';
  }
  if (node.subType === 'UPDATE_CONTACT') {
    return cfg.field || cfg.customFieldKey
      ? `Set ${cfg.field || cfg.customFieldKey} = ${cfg.value ?? 'null'}`
      : 'Configure field update';
  }
  if (node.subType === 'SEND_EMAIL') {
    const tpl = (resources.templates || []).find((t) => t.id === cfg.templateId);
    const camp = (resources.campaigns || []).find((c) => c.id === cfg.campaignId);
    return tpl ? `Template: ${tpl.name}` : camp ? `Campaign: ${camp.name}` : 'Select email template';
  }
  return '';
}

function buildDefaultTriggerNode(triggerType = 'CONTACT_CREATED') {
  return {
    nodeKey: 'trigger_1',
    nodeType: 'TRIGGER',
    subType: triggerType,
    label: TRIGGER_LABELS[triggerType] || 'Contact Created',
    config: {},
    positionX: 0,
    positionY: 0,
    nextNodeKey: null,
    trueNodeKey: null,
    falseNodeKey: null,
  };
}

export default function WorkflowBuilder({ workflowId = null }) {
  const router = useRouter();
  const isNew = !workflowId;

  const metadataQuery = useAutomationMetadata();
  const detailQuery = useAutomationDetail(workflowId, { enabled: !isNew });
  const createMutation = useCreateAutomation();
  const updateMutation = useUpdateAutomation();
  const validateMutation = useValidateAutomation();
  const publishMutation = usePublishAutomation();
  const pauseMutation = usePauseAutomation();
  const resumeMutation = useResumeAutomation();
  const cancelMutation = useCancelAutomation();

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [triggerType, setTriggerType] = useState('CONTACT_CREATED');
  const [nodes, setNodes] = useState([buildDefaultTriggerNode('CONTACT_CREATED')]);
  const [selectedNodeKey, setSelectedNodeKey] = useState(null);
  const [validationResult, setValidationResult] = useState(null);
  const [activeTab, setActiveTab] = useState('builder');
  const [selectedExecId, setSelectedExecId] = useState(null);

  const executionsQuery = useAutomationExecutions(
    workflowId,
    { page: 1, limit: 20 },
    { enabled: !isNew && activeTab === 'executions' },
  );

  const resources = metadataQuery.data?.resources || {};
  const workflow = detailQuery.data;
  const status = workflow?.status || 'DRAFT';
  const isReadOnly = !isNew && (status === 'ACTIVE' || status === 'CANCELLED');

  useEffect(() => {
    if (workflow) {
      setName(workflow.name || '');
      setDescription(workflow.description || '');
      setTriggerType(workflow.triggerType || 'CONTACT_CREATED');
      const loadedNodes =
        Array.isArray(workflow.nodes) && workflow.nodes.length > 0
          ? workflow.nodes.map((n) => ({
              nodeKey: n.nodeKey,
              nodeType: n.nodeType,
              subType: n.subType,
              label: n.label,
              config: n.config || {},
              positionX: n.positionX || 0,
              positionY: n.positionY || 0,
              nextNodeKey: n.nextNodeKey || null,
              trueNodeKey: n.trueNodeKey || null,
              falseNodeKey: n.falseNodeKey || null,
            }))
          : [buildDefaultTriggerNode(workflow.triggerType)];
      setNodes(loadedNodes);
    }
  }, [workflow]);

  const nodeMap = useMemo(() => {
    const map = new Map();
    for (const n of nodes) map.set(n.nodeKey, n);
    return map;
  }, [nodes]);

  const selectedNode = selectedNodeKey ? nodeMap.get(selectedNodeKey) : null;

  const triggerNode = useMemo(
    () => nodes.find((n) => n.nodeType === 'TRIGGER') || null,
    [nodes],
  );

  const handleChangeTriggerType = (nextType) => {
    setTriggerType(nextType);
    setNodes((prev) =>
      prev.map((n) =>
        n.nodeType === 'TRIGGER'
          ? {
              ...n,
              subType: nextType,
              label: TRIGGER_LABELS[nextType] || n.label,
              config: {},
            }
          : n,
      ),
    );
  };

  const addStepNode = (nodeType, subType, label, parentKey = null, edge = 'nextNodeKey') => {
    if (isReadOnly) {
      message.warning('Pause the workflow before modifying steps.');
      return;
    }
    const newKey = makeNodeKey(nodeType.toLowerCase());
    const defaultConfig =
      nodeType === 'WAIT'
        ? { duration: 1, unit: 'HOURS' }
        : nodeType === 'CONDITION'
          ? { matchType: 'ALL', rules: [{ field: 'consentStatus', operator: 'EQUALS', value: 'GRANTED' }] }
          : subType === 'SEND_EMAIL'
            ? { includeCatchAll: true }
            : {};

    const newNode = {
      nodeKey: newKey,
      nodeType,
      subType,
      label,
      config: defaultConfig,
      positionX: 0,
      positionY: nodes.length * 120,
      nextNodeKey: null,
      trueNodeKey: null,
      falseNodeKey: null,
    };

    setNodes((prev) => {
      const updated = prev.map((n) => {
        if (parentKey && n.nodeKey === parentKey && !n[edge]) {
          return { ...n, [edge]: newKey };
        }
        return n;
      });
      // If no parent specified, chain onto trigger if it has no next yet
      if (!parentKey) {
        const trigIdx = updated.findIndex((n) => n.nodeType === 'TRIGGER');
        if (trigIdx >= 0 && !updated[trigIdx].nextNodeKey) {
          updated[trigIdx] = { ...updated[trigIdx], nextNodeKey: newKey };
        }
      }
      return [...updated, newNode];
    });
    setSelectedNodeKey(newKey);
  };

  const updateNode = (nodeKey, patch) => {
    setNodes((prev) => prev.map((n) => (n.nodeKey === nodeKey ? { ...n, ...patch } : n)));
  };

  const deleteNode = (nodeKey) => {
    const target = nodeMap.get(nodeKey);
    if (!target || target.nodeType === 'TRIGGER') return;
    setNodes((prev) =>
      prev
        .filter((n) => n.nodeKey !== nodeKey)
        .map((n) => ({
          ...n,
          nextNodeKey: n.nextNodeKey === nodeKey ? null : n.nextNodeKey,
          trueNodeKey: n.trueNodeKey === nodeKey ? null : n.trueNodeKey,
          falseNodeKey: n.falseNodeKey === nodeKey ? null : n.falseNodeKey,
        })),
    );
    if (selectedNodeKey === nodeKey) setSelectedNodeKey(null);
  };

  const buildPayload = () => {
    const trig = nodes.find((n) => n.nodeType === 'TRIGGER');
    return {
      name: name.trim(),
      description: description.trim() || null,
      triggerType,
      triggerConfig: trig?.config || {},
      nodes: nodes.map((n, idx) => ({
        nodeKey: n.nodeKey,
        nodeType: n.nodeType,
        subType: n.subType,
        label: n.label.trim() || SUBTYPE_LABELS[n.subType] || n.subType,
        config: n.config || {},
        positionX: n.positionX || 0,
        positionY: idx * 120,
        nextNodeKey: n.nextNodeKey || null,
        trueNodeKey: n.trueNodeKey || null,
        falseNodeKey: n.falseNodeKey || null,
      })),
    };
  };

  const handleSave = async () => {
    if (!name.trim() || name.trim().length < 2) {
      message.error('Please enter a workflow name (at least 2 characters).');
      return;
    }
    try {
      const payload = buildPayload();
      if (isNew) {
        const created = await createMutation.mutateAsync(payload);
        message.success('Automation draft created.');
        router.replace(ROUTES.AUTOMATION_DETAIL(created.id));
      } else {
        await updateMutation.mutateAsync({
          workflowId,
          payload: { ...payload, expectedVersion: workflow?.version },
        });
        message.success('Workflow saved.');
        setValidationResult(null);
      }
    } catch (err) {
      message.error(err?.response?.data?.message || err?.message || 'Could not save workflow.');
    }
  };

  const handleValidate = async () => {
    if (isNew) {
      message.info('Save the draft first to run server-side validation.');
      return;
    }
    try {
      const res = await validateMutation.mutateAsync(workflowId);
      setValidationResult(res);
      if (res.valid) {
        message.success('Workflow passed validation and is ready to publish!');
      } else {
        message.warning(`Validation found ${res.errors?.length || 0} issue(s).`);
      }
    } catch (err) {
      message.error(err?.response?.data?.message || err?.message || 'Validation failed.');
    }
  };

  const handlePublish = async () => {
    if (isNew) return;
    try {
      const res = await publishMutation.mutateAsync(workflowId);
      setValidationResult(res.validation || { valid: true, errors: [], warnings: [] });
      message.success('Workflow published and is now ACTIVE.');
    } catch (err) {
      const data = err?.response?.data;
      if (data?.errors) {
        setValidationResult({ valid: false, errors: data.errors, warnings: data.warnings || [] });
      }
      message.error(data?.message || err?.message || 'Could not publish workflow.');
    }
  };

  const handlePause = async () => {
    try {
      await pauseMutation.mutateAsync(workflowId);
      message.success('Workflow paused.');
    } catch (err) {
      message.error(err?.response?.data?.message || err?.message || 'Could not pause workflow.');
    }
  };

  const handleResume = async () => {
    try {
      await resumeMutation.mutateAsync(workflowId);
      message.success('Workflow resumed.');
    } catch (err) {
      message.error(err?.response?.data?.message || err?.message || 'Could not resume workflow.');
    }
  };

  const handleCancel = async () => {
    try {
      await cancelMutation.mutateAsync(workflowId);
      message.success('Workflow cancelled.');
    } catch (err) {
      message.error(err?.response?.data?.message || err?.message || 'Could not cancel workflow.');
    }
  };

  // Recursive visual flow renderer with cycle protection
  const renderNodeChain = (nodeKey, visited = new Set()) => {
    if (!nodeKey || !nodeMap.has(nodeKey)) return null;
    if (visited.has(nodeKey)) {
      return <Tag color="error">Loop detected at {nodeKey}</Tag>;
    }
    const nextVisited = new Set(visited);
    nextVisited.add(nodeKey);
    const node = nodeMap.get(nodeKey);
    const accent = NODE_TYPE_COLORS[node.nodeType] || '#4F46E5';
    const isSelected = selectedNodeKey === node.nodeKey;

    return (
      <div
        key={node.nodeKey}
        style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', width: '100%' }}
      >
        <Card
          size="small"
          hoverable
          onClick={() => setSelectedNodeKey(node.nodeKey)}
          style={{
            width: '100%',
            maxWidth: 340,
            borderColor: isSelected ? accent : undefined,
            borderWidth: isSelected ? 2 : 1,
            borderLeft: `4px solid ${accent}`,
          }}
          title={
            <Space size={6}>
              <span style={{ color: accent }}>{getNodeIcon(node)}</span>
              <Text strong style={{ fontSize: 13 }}>
                {node.label}
              </Text>
            </Space>
          }
          extra={<Tag>{node.nodeType}</Tag>}
        >
          <Space orientation="vertical" size={6} style={{ width: '100%' }}>
            <Text type="secondary" style={{ fontSize: 12 }}>
              {describeNode(node, resources)}
            </Text>
            <Space size={4} wrap>
              <Button
                size="small"
                icon={<SettingOutlined />}
                onClick={(e) => {
                  e.stopPropagation();
                  setSelectedNodeKey(node.nodeKey);
                }}
              >
                Configure
              </Button>
              {node.nodeType !== 'TRIGGER' && !isReadOnly ? (
                <Button
                  size="small"
                  danger
                  icon={<DeleteOutlined />}
                  onClick={(e) => {
                    e.stopPropagation();
                    deleteNode(node.nodeKey);
                  }}
                />
              ) : null}
            </Space>
          </Space>
        </Card>

        {node.nodeType === 'CONDITION' ? (
          <Row gutter={[16, 16]} style={{ width: '100%', marginTop: 12 }} justify="center">
            <Col xs={24} md={12} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
              <Tag color="success" style={{ marginBottom: 8 }}>
                YES Branch
              </Tag>
              {node.trueNodeKey ? (
                renderNodeChain(node.trueNodeKey, nextVisited)
              ) : !isReadOnly ? (
                <Button
                  size="small"
                  type="dashed"
                  icon={<PlusOutlined />}
                  onClick={() => addStepNode('ACTION', 'ADD_TAG', 'Add Tag', node.nodeKey, 'trueNodeKey')}
                >
                  Add YES Step
                </Button>
              ) : (
                <Text type="secondary" style={{ fontSize: 12 }}>End</Text>
              )}
            </Col>
            <Col xs={24} md={12} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
              <Tag color="default" style={{ marginBottom: 8 }}>
                NO Branch
              </Tag>
              {node.falseNodeKey ? (
                renderNodeChain(node.falseNodeKey, nextVisited)
              ) : !isReadOnly ? (
                <Button
                  size="small"
                  type="dashed"
                  icon={<PlusOutlined />}
                  onClick={() => addStepNode('ACTION', 'ADD_TAG', 'Add Tag', node.nodeKey, 'falseNodeKey')}
                >
                  Add NO Step
                </Button>
              ) : (
                <Text type="secondary" style={{ fontSize: 12 }}>End</Text>
              )}
            </Col>
          </Row>
        ) : (
          <>
            <ArrowDownOutlined style={{ margin: '10px 0', color: '#94A3B8' }} />
            {node.nextNodeKey ? (
              renderNodeChain(node.nextNodeKey, nextVisited)
            ) : !isReadOnly ? (
              <Space wrap>
                <Button
                  size="small"
                  type="dashed"
                  icon={<PlusOutlined />}
                  onClick={() => addStepNode('ACTION', 'ADD_TAG', 'Add Tag', node.nodeKey, 'nextNodeKey')}
                >
                  Action
                </Button>
                <Button
                  size="small"
                  type="dashed"
                  icon={<BranchesOutlined />}
                  onClick={() => addStepNode('CONDITION', 'RULE_GROUP', 'Check Condition', node.nodeKey, 'nextNodeKey')}
                >
                  Condition
                </Button>
                <Button
                  size="small"
                  type="dashed"
                  icon={<ClockCircleOutlined />}
                  onClick={() => addStepNode('WAIT', 'DELAY', 'Wait Delay', node.nodeKey, 'nextNodeKey')}
                >
                  Wait
                </Button>
              </Space>
            ) : (
              <Tag>End of Journey</Tag>
            )}
          </>
        )}
      </div>
    );
  };

  if (!isNew && detailQuery.isLoading) {
    return (
      <div style={{ padding: 80, textAlign: 'center' }}>
        <Spin size="large" />
      </div>
    );
  }

  if (!isNew && detailQuery.isError) {
    return (
      <Alert
        type="error"
        showIcon
        title="Unable to load automation workflow"
        description={detailQuery.error?.response?.data?.message || detailQuery.error?.message}
        action={<Button onClick={() => router.push(ROUTES.AUTOMATIONS)}>Back to Automations</Button>}
      />
    );
  }

  const reachableSet = new Set();
  if (triggerNode) {
    const q = [triggerNode.nodeKey];
    while (q.length > 0) {
      const k = q.shift();
      if (reachableSet.has(k)) continue;
      reachableSet.add(k);
      const curr = nodeMap.get(k);
      if (!curr) continue;
      if (curr.nextNodeKey) q.push(curr.nextNodeKey);
      if (curr.trueNodeKey) q.push(curr.trueNodeKey);
      if (curr.falseNodeKey) q.push(curr.falseNodeKey);
    }
  }
  const disconnectedNodes = nodes.filter((n) => !reachableSet.has(n.nodeKey));

  const targetNodeOptions = nodes
    .filter((n) => n.nodeType !== 'TRIGGER' && n.nodeKey !== selectedNodeKey)
    .map((n) => ({ value: n.nodeKey, label: `${n.label} (${n.nodeKey})` }));

  const executionColumns = [
    {
      title: 'Contact',
      key: 'contact',
      render: (_, r) => r.contact?.email || '—',
    },
    {
      title: 'Status',
      dataIndex: 'status',
      key: 'status',
      render: (st) => <ExecutionStatusTag status={st} />,
    },
    {
      title: 'Current Node',
      dataIndex: 'currentNodeKey',
      key: 'currentNodeKey',
      render: (k) => (k ? <Text code>{k}</Text> : '—'),
    },
    {
      title: 'Steps',
      dataIndex: 'stepCount',
      key: 'stepCount',
      align: 'center',
    },
    {
      title: 'Started',
      dataIndex: 'createdAt',
      key: 'createdAt',
      render: (dt) => dayjs(dt).format('YYYY-MM-DD HH:mm'),
    },
    {
      title: 'Action',
      key: 'action',
      render: (_, r) => (
        <Button size="small" icon={<EyeOutlined />} onClick={() => setSelectedExecId(r.id)}>
          Timeline
        </Button>
      ),
    },
  ];

  return (
    <Space orientation="vertical" size={16} style={{ width: '100%' }}>
      <Row justify="space-between" align="middle" gutter={[12, 12]}>
        <Col>
          <Space align="center">
            <Button
              icon={<ArrowLeftOutlined />}
              onClick={() => router.push(ROUTES.AUTOMATIONS)}
            >
              Back
            </Button>
            <Title level={4} style={{ margin: 0 }}>
              {isNew ? 'Create Automation Workflow' : name || 'Automation Builder'}
            </Title>
            {!isNew ? <WorkflowStatusTag status={status} /> : <Tag>Draft</Tag>}
            {workflow?.version ? <Tag color="blue">v{workflow.version}</Tag> : null}
          </Space>
        </Col>
        <Col>
          <Space wrap>
            {!isReadOnly ? (
              <Button
                icon={<SaveOutlined />}
                loading={createMutation.isPending || updateMutation.isPending}
                onClick={handleSave}
              >
                Save Draft
              </Button>
            ) : null}
            {!isNew ? (
              <Button
                icon={<CheckCircleOutlined />}
                loading={validateMutation.isPending}
                onClick={handleValidate}
              >
                Validate
              </Button>
            ) : null}
            {!isNew && (status === 'DRAFT' || status === 'READY') ? (
              <Button
                type="primary"
                icon={<PlayCircleOutlined />}
                loading={publishMutation.isPending}
                onClick={handlePublish}
              >
                Publish
              </Button>
            ) : null}
            {!isNew && status === 'ACTIVE' ? (
              <Button
                icon={<PauseCircleOutlined />}
                loading={pauseMutation.isPending}
                onClick={handlePause}
              >
                Pause
              </Button>
            ) : null}
            {!isNew && status === 'PAUSED' ? (
              <Button
                type="primary"
                icon={<PlayCircleOutlined />}
                loading={resumeMutation.isPending}
                onClick={handleResume}
              >
                Resume
              </Button>
            ) : null}
            {!isNew && status !== 'CANCELLED' ? (
              <Popconfirm
                title="Cancel workflow?"
                description="All active executions will stop immediately."
                okText="Cancel Workflow"
                okButtonProps={{ danger: true }}
                onConfirm={handleCancel}
              >
                <Button danger icon={<StopOutlined />}>
                  Cancel
                </Button>
              </Popconfirm>
            ) : null}
          </Space>
        </Col>
      </Row>

      {isReadOnly ? (
        <Alert
          type={status === 'ACTIVE' ? 'success' : 'warning'}
          showIcon
          title={
            status === 'ACTIVE'
              ? 'Workflow is Active (Read-Only)'
              : 'Workflow is Cancelled (Read-Only)'
          }
          description={
            status === 'ACTIVE'
              ? 'Pause this workflow to modify its steps or connections.'
              : 'Cancelled workflows cannot be edited or re-published.'
          }
        />
      ) : null}

      {validationResult ? (
        <Alert
          type={validationResult.valid ? 'success' : 'error'}
          showIcon
          closable
          onClose={() => setValidationResult(null)}
          title={
            validationResult.valid
              ? 'Workflow Validation Passed'
              : `Validation Failed (${validationResult.errors?.length || 0} error(s))`
          }
          description={
            <Space orientation="vertical" size={4}>
              {(validationResult.errors || []).map((e, i) => (
                <Text key={`err-${i}`} type="danger">
                  • {e.message}
                </Text>
              ))}
              {(validationResult.warnings || []).map((w, i) => (
                <Text key={`warn-${i}`} type="warning">
                  • Warning: {w.message}
                </Text>
              ))}
            </Space>
          }
        />
      ) : null}

      <Card>
        <Tabs
          activeKey={activeTab}
          onChange={setActiveTab}
          items={[
            {
              key: 'builder',
              label: 'Workflow Builder',
              children: (
                <Row gutter={[20, 20]}>
                  <Col xs={24} lg={7}>
                    <Space orientation="vertical" size={16} style={{ width: '100%' }}>
                      <Card size="small" title="Workflow Settings">
                        <Form layout="vertical">
                          <Form.Item label="Workflow Name" required>
                            <Input
                              disabled={isReadOnly}
                              value={name}
                              onChange={(e) => setName(e.target.value)}
                              placeholder="e.g., Welcome Onboarding Journey"
                            />
                          </Form.Item>
                          <Form.Item label="Description">
                            <Input.TextArea
                              rows={2}
                              disabled={isReadOnly}
                              value={description}
                              onChange={(e) => setDescription(e.target.value)}
                              placeholder="Optional internal description"
                            />
                          </Form.Item>
                          <Form.Item label="Trigger Event" required>
                            <Select
                              disabled={isReadOnly}
                              value={triggerType}
                              onChange={handleChangeTriggerType}
                              options={Object.entries(TRIGGER_LABELS).map(([value, label]) => ({
                                value,
                                label,
                              }))}
                            />
                          </Form.Item>
                        </Form>
                      </Card>

                      {!isReadOnly ? (
                        <Card size="small" title="Add Step">
                          <Space orientation="vertical" size={8} style={{ width: '100%' }}>
                            <Button
                              block
                              icon={<TagsOutlined />}
                              onClick={() => addStepNode('ACTION', 'ADD_TAG', 'Add Tag')}
                            >
                              Add Tag Action
                            </Button>
                            <Button
                              block
                              icon={<TagsOutlined />}
                              onClick={() => addStepNode('ACTION', 'REMOVE_TAG', 'Remove Tag')}
                            >
                              Remove Tag Action
                            </Button>
                            <Button
                              block
                              icon={<UserOutlined />}
                              onClick={() =>
                                addStepNode('ACTION', 'UPDATE_CONTACT', 'Update Contact')
                              }
                            >
                              Update Contact Action
                            </Button>
                            <Button
                              block
                              icon={<MailOutlined />}
                              onClick={() =>
                                addStepNode('ACTION', 'SEND_EMAIL', 'Send Campaign Email')
                              }
                            >
                              Send Campaign Email
                            </Button>
                            <Divider style={{ margin: '6px 0' }} />
                            <Button
                              block
                              icon={<BranchesOutlined />}
                              onClick={() =>
                                addStepNode('CONDITION', 'RULE_GROUP', 'Condition (AND / OR)')
                              }
                            >
                              Condition Branch
                            </Button>
                            <Button
                              block
                              icon={<ClockCircleOutlined />}
                              onClick={() => addStepNode('WAIT', 'DELAY', 'Wait Delay')}
                            >
                              Wait / Delay
                            </Button>
                          </Space>
                        </Card>
                      ) : null}
                    </Space>
                  </Col>

                  <Col xs={24} lg={17}>
                    <Card
                      size="small"
                      title="Visual Journey Canvas"
                      style={{ minHeight: 460 }}
                    >
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '16px 8px' }}>
                        {triggerNode ? (
                          renderNodeChain(triggerNode.nodeKey)
                        ) : (
                          <Empty description="No trigger node configured." />
                        )}
                      </div>

                      {disconnectedNodes.length > 0 ? (
                        <>
                          <Divider titlePlacement="left">Disconnected Steps</Divider>
                          <Row gutter={[12, 12]}>
                            {disconnectedNodes.map((n) => (
                              <Col xs={24} md={12} key={n.nodeKey}>
                                <Card
                                  size="small"
                                  hoverable
                                  onClick={() => setSelectedNodeKey(n.nodeKey)}
                                  extra={
                                    !isReadOnly ? (
                                      <Button
                                        size="small"
                                        danger
                                        icon={<DeleteOutlined />}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          deleteNode(n.nodeKey);
                                        }}
                                      />
                                    ) : null
                                  }
                                  title={n.label}
                                >
                                  <Text type="warning" style={{ fontSize: 12 }}>
                                    Not connected yet — select a previous step to link here.
                                  </Text>
                                </Card>
                              </Col>
                            ))}
                          </Row>
                        </>
                      ) : null}
                    </Card>
                  </Col>
                </Row>
              ),
            },
            ...(!isNew
              ? [
                  {
                    key: 'executions',
                    label: `Executions (${workflow?.executionStats?.total ?? 0})`,
                    children: (
                      <Table
                        rowKey="id"
                        loading={executionsQuery.isLoading}
                        columns={executionColumns}
                        dataSource={executionsQuery.data?.items || []}
                        locale={{ emptyText: <Empty description="No executions for this workflow yet." /> }}
                      />
                    ),
                  },
                ]
              : []),
          ]}
        />
      </Card>

      <Drawer
        title={selectedNode ? `Configure: ${selectedNode.label}` : 'Configure Step'}
        open={Boolean(selectedNode)}
        onClose={() => setSelectedNodeKey(null)}
        size={480}
        extra={
          selectedNode && selectedNode.nodeType !== 'TRIGGER' && !isReadOnly ? (
            <Button danger size="small" icon={<DeleteOutlined />} onClick={() => deleteNode(selectedNode.nodeKey)}>
              Delete
            </Button>
          ) : null
        }
      >
        {selectedNode ? (
          <Form layout="vertical" disabled={isReadOnly}>
            <Form.Item label="Step Label">
              <Input
                value={selectedNode.label}
                onChange={(e) => updateNode(selectedNode.nodeKey, { label: e.target.value })}
              />
            </Form.Item>

            <Form.Item label="Node Key">
              <Input value={selectedNode.nodeKey} disabled />
            </Form.Item>

            {selectedNode.nodeType === 'TRIGGER' && selectedNode.subType === 'CONTACT_ADDED_TO_LIST' ? (
              <Form.Item label="Contact List" required>
                <Select
                  placeholder="Select contact list"
                  value={selectedNode.config?.listId}
                  onChange={(val) =>
                    updateNode(selectedNode.nodeKey, {
                      config: { ...(selectedNode.config || {}), listId: val },
                    })
                  }
                  options={(resources.lists || []).map((l) => ({ value: l.id, label: l.name }))}
                />
              </Form.Item>
            ) : null}

            {selectedNode.nodeType === 'TRIGGER' && selectedNode.subType === 'CONTACT_TAG_ADDED' ? (
              <Form.Item label="Tag" required>
                <Select
                  placeholder="Select tag"
                  value={selectedNode.config?.tagId}
                  onChange={(val) =>
                    updateNode(selectedNode.nodeKey, {
                      config: { ...(selectedNode.config || {}), tagId: val },
                    })
                  }
                  options={(resources.tags || []).map((t) => ({ value: t.id, label: t.name }))}
                />
              </Form.Item>
            ) : null}

            {selectedNode.nodeType === 'TRIGGER' && selectedNode.subType === 'FORM_SUBMITTED' ? (
              <Form.Item label="Signup Form" required>
                <Select
                  placeholder="Select signup form"
                  value={selectedNode.config?.formId}
                  onChange={(val) =>
                    updateNode(selectedNode.nodeKey, {
                      config: { ...(selectedNode.config || {}), formId: val },
                    })
                  }
                  options={(resources.forms || []).map((f) => ({
                    value: f.id,
                    label: `${f.name} (${f.status})`,
                  }))}
                />
              </Form.Item>
            ) : null}

            {(selectedNode.subType === 'ADD_TAG' || selectedNode.subType === 'REMOVE_TAG') ? (
              <Form.Item label="Tag" required>
                <Select
                  placeholder="Select tag"
                  value={selectedNode.config?.tagId}
                  onChange={(val) =>
                    updateNode(selectedNode.nodeKey, {
                      config: { ...(selectedNode.config || {}), tagId: val },
                    })
                  }
                  options={(resources.tags || []).map((t) => ({ value: t.id, label: t.name }))}
                />
              </Form.Item>
            ) : null}

            {selectedNode.subType === 'UPDATE_CONTACT' ? (
              <>
                <Form.Item label="Profile Attribute (Safe Allow-List)">
                  <Select
                    allowClear
                    placeholder="Select contact attribute"
                    value={selectedNode.config?.field}
                    onChange={(val) =>
                      updateNode(selectedNode.nodeKey, {
                        config: {
                          ...(selectedNode.config || {}),
                          field: val || null,
                          customFieldKey: val ? null : selectedNode.config?.customFieldKey,
                        },
                      })
                    }
                    options={(metadataQuery.data?.contactUpdateFields || []).map((f) => ({
                      value: f,
                      label: f,
                    }))}
                  />
                </Form.Item>
                <Form.Item label="Or Custom Field Key">
                  <Select
                    allowClear
                    placeholder="Select custom field"
                    value={selectedNode.config?.customFieldKey}
                    onChange={(val) =>
                      updateNode(selectedNode.nodeKey, {
                        config: {
                          ...(selectedNode.config || {}),
                          customFieldKey: val || null,
                          field: val ? null : selectedNode.config?.field,
                        },
                      })
                    }
                    options={(resources.customFields || []).map((cf) => ({
                      value: cf.key,
                      label: `${cf.name} (${cf.key})`,
                    }))}
                  />
                </Form.Item>
                <Form.Item label="New Value">
                  <Input
                    value={selectedNode.config?.value ?? ''}
                    onChange={(e) =>
                      updateNode(selectedNode.nodeKey, {
                        config: { ...(selectedNode.config || {}), value: e.target.value },
                      })
                    }
                  />
                </Form.Item>
              </>
            ) : null}

            {selectedNode.subType === 'SEND_EMAIL' ? (
              <>
                <Alert
                  type="warning"
                  showIcon
                  style={{ marginBottom: 12 }}
                  title="Email Delivery Disabled (SMTP_ENABLED=false)"
                  description="This step enforces consent, suppression, and fresh verification checks before recording an explicit non-sending result."
                />
                <Form.Item label="Email Template">
                  <Select
                    allowClear
                    placeholder="Select email template"
                    value={selectedNode.config?.templateId}
                    onChange={(val) =>
                      updateNode(selectedNode.nodeKey, {
                        config: { ...(selectedNode.config || {}), templateId: val || null },
                      })
                    }
                    options={(resources.templates || []).map((t) => ({
                      value: t.id,
                      label: `${t.name} (${t.status})`,
                    }))}
                  />
                </Form.Item>
                <Form.Item label="Or Linked Campaign">
                  <Select
                    allowClear
                    placeholder="Select campaign"
                    value={selectedNode.config?.campaignId}
                    onChange={(val) =>
                      updateNode(selectedNode.nodeKey, {
                        config: { ...(selectedNode.config || {}), campaignId: val || null },
                      })
                    }
                    options={(resources.campaigns || []).map((c) => ({
                      value: c.id,
                      label: c.name,
                    }))}
                  />
                </Form.Item>
                <Form.Item label="Email Subject Override">
                  <Input
                    value={selectedNode.config?.subject || ''}
                    onChange={(e) =>
                      updateNode(selectedNode.nodeKey, {
                        config: { ...(selectedNode.config || {}), subject: e.target.value || null },
                      })
                    }
                  />
                </Form.Item>
                <Form.Item label="Allow Catch-All Verified Addresses (with warning)">
                  <Switch
                    checked={selectedNode.config?.includeCatchAll !== false}
                    onChange={(checked) =>
                      updateNode(selectedNode.nodeKey, {
                        config: { ...(selectedNode.config || {}), includeCatchAll: checked },
                      })
                    }
                  />
                </Form.Item>
              </>
            ) : null}

            {selectedNode.nodeType === 'WAIT' ? (
              <Row gutter={12}>
                <Col span={12}>
                  <Form.Item label="Duration" required>
                    <InputNumber
                      min={1}
                      max={365}
                      style={{ width: '100%' }}
                      value={selectedNode.config?.duration ?? 1}
                      onChange={(val) =>
                        updateNode(selectedNode.nodeKey, {
                          config: { ...(selectedNode.config || {}), duration: val || 1 },
                        })
                      }
                    />
                  </Form.Item>
                </Col>
                <Col span={12}>
                  <Form.Item label="Unit" required>
                    <Select
                      value={selectedNode.config?.unit || 'HOURS'}
                      onChange={(val) =>
                        updateNode(selectedNode.nodeKey, {
                          config: { ...(selectedNode.config || {}), unit: val },
                        })
                      }
                      options={[
                        { value: 'MINUTES', label: 'Minutes' },
                        { value: 'HOURS', label: 'Hours' },
                        { value: 'DAYS', label: 'Days' },
                      ]}
                    />
                  </Form.Item>
                </Col>
              </Row>
            ) : null}

            {selectedNode.nodeType === 'CONDITION' ? (
              <>
                <Form.Item label="Match Type">
                  <Select
                    value={selectedNode.config?.matchType || 'ALL'}
                    onChange={(val) =>
                      updateNode(selectedNode.nodeKey, {
                        config: { ...(selectedNode.config || {}), matchType: val },
                      })
                    }
                    options={[
                      { value: 'ALL', label: 'ALL rules must match (AND)' },
                      { value: 'ANY', label: 'ANY rule must match (OR)' },
                    ]}
                  />
                </Form.Item>
                <Divider titlePlacement="left">Rules</Divider>
                {(selectedNode.config?.rules || []).map((rule, idx) => (
                  <Card
                    key={idx}
                    size="small"
                    style={{ marginBottom: 8 }}
                    extra={
                      (selectedNode.config?.rules || []).length > 1 ? (
                        <Button
                          size="small"
                          danger
                          icon={<DeleteOutlined />}
                          onClick={() => {
                            const nextRules = (selectedNode.config?.rules || []).filter((_, i) => i !== idx);
                            updateNode(selectedNode.nodeKey, {
                              config: { ...(selectedNode.config || {}), rules: nextRules },
                            });
                          }}
                        />
                      ) : null
                    }
                  >
                    <Space orientation="vertical" size={6} style={{ width: '100%' }}>
                      <Select
                        size="small"
                        value={rule.field}
                        onChange={(val) => {
                          const nextRules = [...(selectedNode.config?.rules || [])];
                          nextRules[idx] = { field: val, operator: 'EQUALS', value: '' };
                          updateNode(selectedNode.nodeKey, {
                            config: { ...(selectedNode.config || {}), rules: nextRules },
                          });
                        }}
                        options={(metadataQuery.data?.conditionFields || []).map((f) => ({
                          value: f,
                          label: f,
                        }))}
                      />
                      <Select
                        size="small"
                        value={rule.operator}
                        onChange={(val) => {
                          const nextRules = [...(selectedNode.config?.rules || [])];
                          nextRules[idx] = { ...rule, operator: val };
                          updateNode(selectedNode.nodeKey, {
                            config: { ...(selectedNode.config || {}), rules: nextRules },
                          });
                        }}
                        options={(metadataQuery.data?.conditionOperators || []).map((op) => ({
                          value: op,
                          label: op,
                        }))}
                      />
                      {rule.field === 'customField' ? (
                        <Input
                          size="small"
                          placeholder="Custom field key"
                          value={rule.customFieldKey || ''}
                          onChange={(e) => {
                            const nextRules = [...(selectedNode.config?.rules || [])];
                            nextRules[idx] = { ...rule, customFieldKey: e.target.value };
                            updateNode(selectedNode.nodeKey, {
                              config: { ...(selectedNode.config || {}), rules: nextRules },
                            });
                          }}
                        />
                      ) : null}
                      {rule.field === 'listMembership' ? (
                        <Select
                          size="small"
                          placeholder="Select list"
                          value={rule.value || undefined}
                          onChange={(val) => {
                            const nextRules = [...(selectedNode.config?.rules || [])];
                            nextRules[idx] = { ...rule, value: val };
                            updateNode(selectedNode.nodeKey, {
                              config: { ...(selectedNode.config || {}), rules: nextRules },
                            });
                          }}
                          options={(resources.lists || []).map((l) => ({ value: l.id, label: l.name }))}
                        />
                      ) : rule.field === 'tagMembership' ? (
                        <Select
                          size="small"
                          placeholder="Select tag"
                          value={rule.value || undefined}
                          onChange={(val) => {
                            const nextRules = [...(selectedNode.config?.rules || [])];
                            nextRules[idx] = { ...rule, value: val };
                            updateNode(selectedNode.nodeKey, {
                              config: { ...(selectedNode.config || {}), rules: nextRules },
                            });
                          }}
                          options={(resources.tags || []).map((t) => ({ value: t.id, label: t.name }))}
                        />
                      ) : rule.field === 'segmentMembership' ? (
                        <Select
                          size="small"
                          placeholder="Select segment"
                          value={rule.value || undefined}
                          onChange={(val) => {
                            const nextRules = [...(selectedNode.config?.rules || [])];
                            nextRules[idx] = { ...rule, value: val };
                            updateNode(selectedNode.nodeKey, {
                              config: { ...(selectedNode.config || {}), rules: nextRules },
                            });
                          }}
                          options={(resources.segments || []).map((s) => ({ value: s.id, label: s.name }))}
                        />
                      ) : (
                        <Input
                          size="small"
                          placeholder="Value (e.g., GRANTED, SUBSCRIBED)"
                          value={rule.value ?? ''}
                          onChange={(e) => {
                            const nextRules = [...(selectedNode.config?.rules || [])];
                            nextRules[idx] = { ...rule, value: e.target.value };
                            updateNode(selectedNode.nodeKey, {
                              config: { ...(selectedNode.config || {}), rules: nextRules },
                            });
                          }}
                        />
                      )}
                    </Space>
                  </Card>
                ))}
                <Button
                  size="small"
                  block
                  type="dashed"
                  icon={<PlusOutlined />}
                  onClick={() =>
                    updateNode(selectedNode.nodeKey, {
                      config: {
                        ...(selectedNode.config || {}),
                        rules: [
                          ...(selectedNode.config?.rules || []),
                          { field: 'consentStatus', operator: 'EQUALS', value: 'GRANTED' },
                        ],
                      },
                    })
                  }
                >
                  Add Rule
                </Button>
              </>
            ) : null}

            <Divider titlePlacement="left">Connections</Divider>
            {selectedNode.nodeType === 'CONDITION' ? (
              <>
                <Form.Item label="YES Branch Next Step">
                  <Select
                    allowClear
                    placeholder="End of branch"
                    value={selectedNode.trueNodeKey}
                    onChange={(val) =>
                      updateNode(selectedNode.nodeKey, { trueNodeKey: val || null })
                    }
                    options={targetNodeOptions}
                  />
                </Form.Item>
                <Form.Item label="NO Branch Next Step">
                  <Select
                    allowClear
                    placeholder="End of branch"
                    value={selectedNode.falseNodeKey}
                    onChange={(val) =>
                      updateNode(selectedNode.nodeKey, { falseNodeKey: val || null })
                    }
                    options={targetNodeOptions}
                  />
                </Form.Item>
              </>
            ) : (
              <Form.Item label="Next Step">
                <Select
                  allowClear
                  placeholder="End of journey"
                  value={selectedNode.nextNodeKey}
                  onChange={(val) =>
                    updateNode(selectedNode.nodeKey, { nextNodeKey: val || null })
                  }
                  options={targetNodeOptions}
                />
              </Form.Item>
            )}
          </Form>
        ) : null}
      </Drawer>

      <ExecutionDetailDrawer
        executionId={selectedExecId}
        open={Boolean(selectedExecId)}
        onClose={() => setSelectedExecId(null)}
      />
    </Space>
  );
}
