'use client';

import { Tag } from 'antd';

const FORM_STATUS_MAP = {
  DRAFT: { color: 'default', label: 'Draft' },
  PUBLISHED: { color: 'success', label: 'Published' },
  PAUSED: { color: 'warning', label: 'Paused' },
  ARCHIVED: { color: 'default', label: 'Archived' },
};

const SUBMISSION_STATUS_MAP = {
  ACCEPTED: { color: 'success', label: 'Accepted' },
  PENDING_VERIFICATION: { color: 'processing', label: 'Pending Verification' },
  REJECTED: { color: 'error', label: 'Rejected' },
  SUPPRESSED: { color: 'volcano', label: 'Suppressed' },
  DUPLICATE: { color: 'default', label: 'Duplicate' },
  SPAM_BLOCKED: { color: 'magenta', label: 'Spam Blocked' },
};

export const FIELD_TYPE_LABELS = {
  FIRST_NAME: 'First Name',
  LAST_NAME: 'Last Name',
  EMAIL: 'Email Address',
  PHONE: 'Phone',
  TEXT: 'Text Input',
  NUMBER: 'Number',
  DROPDOWN: 'Dropdown',
  RADIO: 'Radio Buttons',
  CHECKBOX: 'Checkbox',
  DATE: 'Date',
  TEXTAREA: 'Multiline Text',
};

export function FormStatusTag({ status }) {
  const cfg = FORM_STATUS_MAP[status] || { color: 'default', label: status || 'Unknown' };
  return <Tag color={cfg.color}>{cfg.label}</Tag>;
}

export function SubmissionStatusTag({ status }) {
  const cfg = SUBMISSION_STATUS_MAP[status] || { color: 'default', label: status || 'Unknown' };
  return <Tag color={cfg.color}>{cfg.label}</Tag>;
}
