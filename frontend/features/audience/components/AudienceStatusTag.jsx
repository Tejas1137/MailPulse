'use client';

import { Tag } from 'antd';
import {
  CONSENT_STATUS_META,
  CONTACT_STATUS_META,
} from '../constants/audienceConstants';

export function ContactStatusTag({ status }) {
  const meta = CONTACT_STATUS_META[status] || { label: status || 'Unknown', color: 'default' };
  return <Tag color={meta.color}>{meta.label}</Tag>;
}

export function ConsentStatusTag({ status }) {
  const meta = CONSENT_STATUS_META[status] || { label: status || 'Unknown', color: 'default' };
  return <Tag color={meta.color}>{meta.label}</Tag>;
}
