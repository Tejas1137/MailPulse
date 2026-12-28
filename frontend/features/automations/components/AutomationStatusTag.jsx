'use client';

import { Tag } from 'antd';

const WORKFLOW_STATUS_MAP = {
  DRAFT: { color: 'default', label: 'Draft' },
  READY: { color: 'cyan', label: 'Ready' },
  ACTIVE: { color: 'success', label: 'Active' },
  PAUSED: { color: 'warning', label: 'Paused' },
  CANCELLED: { color: 'error', label: 'Cancelled' },
};

const EXECUTION_STATUS_MAP = {
  PENDING: { color: 'default', label: 'Pending' },
  RUNNING: { color: 'processing', label: 'Running' },
  WAITING: { color: 'purple', label: 'Waiting' },
  COMPLETED: { color: 'success', label: 'Completed' },
  FAILED: { color: 'error', label: 'Failed' },
  PAUSED: { color: 'warning', label: 'Paused' },
  CANCELLED: { color: 'default', label: 'Cancelled' },
};

const STEP_STATUS_MAP = {
  PENDING: { color: 'default', label: 'Pending' },
  RUNNING: { color: 'processing', label: 'Running' },
  COMPLETED: { color: 'success', label: 'Completed' },
  SKIPPED: { color: 'warning', label: 'Skipped' },
  FAILED: { color: 'error', label: 'Failed' },
};

export const TRIGGER_LABELS = {
  CONTACT_CREATED: 'Contact Created',
  CONTACT_UPDATED: 'Contact Updated',
  CONTACT_ADDED_TO_LIST: 'Contact Added to List',
  CONTACT_TAG_ADDED: 'Contact Assigned Tag',
  FORM_SUBMITTED: 'Form Submitted',
};

export const NODE_TYPE_COLORS = {
  TRIGGER: '#4F46E5',
  ACTION: '#0EA5E9',
  CONDITION: '#D97706',
  WAIT: '#7C3AED',
};

export const SUBTYPE_LABELS = {
  CONTACT_CREATED: 'Contact Created',
  CONTACT_UPDATED: 'Contact Updated',
  CONTACT_ADDED_TO_LIST: 'Contact Added to List',
  CONTACT_TAG_ADDED: 'Contact Assigned Tag',
  FORM_SUBMITTED: 'Form Submitted',
  ADD_TAG: 'Add Tag',
  REMOVE_TAG: 'Remove Tag',
  UPDATE_CONTACT: 'Update Contact Field',
  SEND_EMAIL: 'Send Campaign Email',
  RULE_GROUP: 'Condition (AND / OR)',
  DELAY: 'Wait / Delay',
};

export function WorkflowStatusTag({ status }) {
  const cfg = WORKFLOW_STATUS_MAP[status] || { color: 'default', label: status || 'Unknown' };
  return <Tag color={cfg.color}>{cfg.label}</Tag>;
}

export function ExecutionStatusTag({ status }) {
  const cfg = EXECUTION_STATUS_MAP[status] || { color: 'default', label: status || 'Unknown' };
  return <Tag color={cfg.color}>{cfg.label}</Tag>;
}

export function StepStatusTag({ status }) {
  const cfg = STEP_STATUS_MAP[status] || { color: 'default', label: status || 'Unknown' };
  return <Tag color={cfg.color}>{cfg.label}</Tag>;
}
