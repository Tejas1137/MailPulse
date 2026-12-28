'use client';

import { useEffect, useState } from 'react';
import {
  Alert,
  App,
  AutoComplete,
  Button,
  Col,
  DatePicker,
  Divider,
  Drawer,
  Form,
  Input,
  InputNumber,
  Row,
  Select,
  Space,
  Switch,
  Typography,
} from 'antd';
import dayjs from 'dayjs';
import {
  useCreateContact,
  useCustomFieldsList,
  useUpdateContact,
} from '@/hooks/useAudience';
import { getUserFriendlyErrorMessage } from '@/utils/handleApiError';
import {
  COMMON_TIMEZONE_OPTIONS,
  CONSENT_SOURCE_SUGGESTIONS,
  CONSENT_STATUS_OPTIONS,
  CONTACT_STATUS_OPTIONS,
} from '../constants/audienceConstants';

function mapCustomFieldValuesForForm(customFields, definitions) {
  const result = {};
  if (!customFields || typeof customFields !== 'object') return result;

  for (const def of definitions) {
    const raw = customFields[def.key];
    if (raw === undefined || raw === null) continue;
    if (def.fieldType === 'DATE') {
      const parsed = dayjs(raw);
      result[def.key] = parsed.isValid() ? parsed : undefined;
    } else {
      result[def.key] = raw;
    }
  }
  return result;
}

function serializeCustomFieldValues(formCustomFields, definitions) {
  if (!formCustomFields || typeof formCustomFields !== 'object') return undefined;
  const out = {};

  for (const def of definitions) {
    const val = formCustomFields[def.key];
    if (val === undefined) continue;
    if (val === null || val === '') {
      out[def.key] = null;
      continue;
    }
    if (def.fieldType === 'DATE') {
      out[def.key] = dayjs.isDayjs(val) ? val.format('YYYY-MM-DD') : String(val);
    } else if (def.fieldType === 'BOOLEAN') {
      out[def.key] = Boolean(val);
    } else {
      out[def.key] = val;
    }
  }

  return Object.keys(out).length > 0 ? out : undefined;
}

export default function ContactFormDrawer({
  open,
  contact = null,
  onClose,
  onSuccess,
}) {
  const isEdit = Boolean(contact?.id);
  const [form] = Form.useForm();
  const { notification } = App.useApp();
  const [submitError, setSubmitError] = useState('');

  const { data: customFieldsData } = useCustomFieldsList({ enabled: open });
  const definitions = customFieldsData?.items || [];

  const createMutation = useCreateContact();
  const updateMutation = useUpdateContact();
  const isSaving = createMutation.isPending || updateMutation.isPending;

  const watchedConsentStatus = Form.useWatch('consentStatus', form);
  const watchedStatus = Form.useWatch('status', form);

  useEffect(() => {
    if (!open) return;
    setSubmitError('');

    if (contact) {
      form.setFieldsValue({
        email: contact.email || '',
        firstName: contact.firstName || '',
        lastName: contact.lastName || '',
        phone: contact.phone || '',
        company: contact.company || '',
        jobTitle: contact.jobTitle || '',
        country: contact.country || '',
        timezone: contact.timezone || undefined,
        status: contact.status || 'PENDING',
        consentStatus: contact.consentStatus || 'UNKNOWN',
        consentSource: contact.consentSource || '',
        customFields: mapCustomFieldValuesForForm(contact.customFields, definitions),
      });
    } else {
      form.resetFields();
      form.setFieldsValue({
        status: 'PENDING',
        consentStatus: 'UNKNOWN',
      });
    }
  }, [open, contact, definitions.length]);

  const handleSubmit = async (values) => {
    setSubmitError('');

    const payload = {
      email: values.email,
      firstName: values.firstName,
      lastName: values.lastName,
      phone: values.phone,
      company: values.company,
      jobTitle: values.jobTitle,
      country: values.country,
      timezone: values.timezone,
      status: values.status,
      consentStatus: values.consentStatus,
      consentSource: values.consentSource,
    };

    const customFields = serializeCustomFieldValues(values.customFields, definitions);
    if (customFields) {
      payload.customFields = customFields;
    }

    try {
      const saved = isEdit
        ? await updateMutation.mutateAsync({ contactId: contact.id, payload })
        : await createMutation.mutateAsync(payload);

      notification.success({
        title: isEdit ? 'Contact updated' : 'Contact created',
        description: `${saved?.email || values.email} has been saved.`,
        placement: 'topRight',
      });
      onSuccess?.(saved);
      onClose?.();
    } catch (err) {
      setSubmitError(getUserFriendlyErrorMessage(err, 'Could not save this contact.'));
    }
  };

  return (
    <Drawer
      open={open}
      title={isEdit ? 'Edit Contact' : 'Add Contact'}
      size={540}
      onClose={onClose}
      destroyOnHidden
      extra={
        <Space>
          <Button onClick={onClose} disabled={isSaving}>
            Cancel
          </Button>
          <Button type="primary" loading={isSaving} onClick={() => form.submit()}>
            {isEdit ? 'Save Changes' : 'Create Contact'}
          </Button>
        </Space>
      }
    >
      <Form
        form={form}
        layout="vertical"
        onFinish={handleSubmit}
        requiredMark="optional"
        initialValues={{ status: 'PENDING', consentStatus: 'UNKNOWN' }}
      >
        {submitError ? (
          <Alert
            type="error"
            showIcon
            closable
            title="Unable to save contact"
            description={submitError}
            onClose={() => setSubmitError('')}
            style={{ marginBottom: 16 }}
          />
        ) : null}

        <Typography.Text strong>Basic Information</Typography.Text>
        <Divider style={{ margin: '8px 0 16px' }} />

        <Form.Item
          name="email"
          label="Email Address"
          rules={[
            { required: true, message: 'Email address is required.' },
            { type: 'email', message: 'Enter a valid email address.' },
            { max: 255, message: 'Email must be 255 characters or fewer.' },
          ]}
        >
          <Input placeholder="name@company.com" autoComplete="off" />
        </Form.Item>

        <Row gutter={12}>
          <Col xs={24} sm={12}>
            <Form.Item name="firstName" label="First Name" rules={[{ max: 100 }]}>
              <Input placeholder="Jane" />
            </Form.Item>
          </Col>
          <Col xs={24} sm={12}>
            <Form.Item name="lastName" label="Last Name" rules={[{ max: 100 }]}>
              <Input placeholder="Doe" />
            </Form.Item>
          </Col>
        </Row>

        <Row gutter={12}>
          <Col xs={24} sm={12}>
            <Form.Item name="phone" label="Phone" rules={[{ max: 40 }]}>
              <Input placeholder="+91 98765 43210" />
            </Form.Item>
          </Col>
          <Col xs={24} sm={12}>
            <Form.Item name="company" label="Company" rules={[{ max: 150 }]}>
              <Input placeholder="Acme Corp" />
            </Form.Item>
          </Col>
        </Row>

        <Row gutter={12}>
          <Col xs={24} sm={12}>
            <Form.Item name="jobTitle" label="Job Title" rules={[{ max: 120 }]}>
              <Input placeholder="Marketing Manager" />
            </Form.Item>
          </Col>
          <Col xs={24} sm={12}>
            <Form.Item name="country" label="Country" rules={[{ max: 100 }]}>
              <Input placeholder="India" />
            </Form.Item>
          </Col>
        </Row>

        <Form.Item name="timezone" label="Timezone">
          <Select
            allowClear
            showSearch
            placeholder="Select timezone"
            options={COMMON_TIMEZONE_OPTIONS}
          />
        </Form.Item>

        <Typography.Text strong>Status &amp; Marketing Consent</Typography.Text>
        <Divider style={{ margin: '8px 0 12px' }} />

        <Alert
          type="info"
          showIcon
          title="GDPR & India DPDP Notice"
          description="Marketing consent is never granted automatically. Only set status to Subscribed when valid marketing consent has been recorded."
          style={{ marginBottom: 16 }}
        />

        <Row gutter={12}>
          <Col xs={24} sm={12}>
            <Form.Item
              name="consentStatus"
              label="Consent Status"
              rules={[{ required: true }]}
            >
              <Select options={CONSENT_STATUS_OPTIONS} />
            </Form.Item>
          </Col>
          <Col xs={24} sm={12}>
            <Form.Item
              name="status"
              label="Contact Status"
              dependencies={['consentStatus']}
              rules={[
                { required: true },
                ({ getFieldValue }) => ({
                  validator(_, value) {
                    const consent = getFieldValue('consentStatus');
                    if (
                      value === 'SUBSCRIBED' &&
                      (consent === 'DENIED' || consent === 'WITHDRAWN')
                    ) {
                      return Promise.reject(
                        new Error('Cannot set Subscribed when consent is Denied or Withdrawn.'),
                      );
                    }
                    return Promise.resolve();
                  },
                }),
              ]}
            >
              <Select options={CONTACT_STATUS_OPTIONS} />
            </Form.Item>
          </Col>
        </Row>

        <Form.Item
          name="consentSource"
          label="Consent Source"
          dependencies={['consentStatus']}
          tooltip="Required when Consent Status is Granted (e.g. signup_form, double_opt_in, manual_entry)."
          rules={[
            { max: 100 },
            ({ getFieldValue }) => ({
              validator(_, value) {
                if (
                  getFieldValue('consentStatus') === 'GRANTED' &&
                  (!value || !String(value).trim())
                ) {
                  return Promise.reject(
                    new Error('Consent source is required when consent is Granted.'),
                  );
                }
                return Promise.resolve();
              },
            }),
          ]}
        >
          <AutoComplete
            allowClear
            options={CONSENT_SOURCE_SUGGESTIONS}
            placeholder={
              watchedConsentStatus === 'GRANTED'
                ? 'Required (e.g. signup_form)'
                : 'Optional source'
            }
          />
        </Form.Item>

        {watchedStatus === 'SUBSCRIBED' && watchedConsentStatus === 'UNKNOWN' ? (
          <Alert
            type="warning"
            showIcon
            title="Consent is currently Unknown"
            description="Record explicit consent source and set Consent Status to Granted before sending marketing campaigns."
            style={{ marginBottom: 16 }}
          />
        ) : null}

        {definitions.length > 0 ? (
          <>
            <Typography.Text strong>Custom Fields</Typography.Text>
            <Divider style={{ margin: '8px 0 16px' }} />

            {definitions.map((def) => {
              const fieldRules = def.isRequired
                ? [{ required: true, message: `${def.name} is required.` }]
                : [];

              if (def.fieldType === 'NUMBER') {
                return (
                  <Form.Item
                    key={def.id}
                    name={['customFields', def.key]}
                    label={def.name}
                    rules={fieldRules}
                  >
                    <InputNumber style={{ width: '100%' }} placeholder={`Enter ${def.name}`} />
                  </Form.Item>
                );
              }

              if (def.fieldType === 'DATE') {
                return (
                  <Form.Item
                    key={def.id}
                    name={['customFields', def.key]}
                    label={def.name}
                    rules={fieldRules}
                  >
                    <DatePicker style={{ width: '100%' }} format="YYYY-MM-DD" />
                  </Form.Item>
                );
              }

              if (def.fieldType === 'BOOLEAN') {
                return (
                  <Form.Item
                    key={def.id}
                    name={['customFields', def.key]}
                    label={def.name}
                    valuePropName="checked"
                    rules={fieldRules}
                  >
                    <Switch checkedChildren="Yes" unCheckedChildren="No" />
                  </Form.Item>
                );
              }

              if (def.fieldType === 'DROPDOWN') {
                const opts = Array.isArray(def.options)
                  ? def.options.map((opt) => ({ label: opt, value: opt }))
                  : [];
                return (
                  <Form.Item
                    key={def.id}
                    name={['customFields', def.key]}
                    label={def.name}
                    rules={fieldRules}
                  >
                    <Select allowClear placeholder={`Select ${def.name}`} options={opts} />
                  </Form.Item>
                );
              }

              return (
                <Form.Item
                  key={def.id}
                  name={['customFields', def.key]}
                  label={def.name}
                  rules={[{ max: 1000 }, ...fieldRules]}
                >
                  <Input placeholder={`Enter ${def.name}`} />
                </Form.Item>
              );
            })}
          </>
        ) : null}
      </Form>
    </Drawer>
  );
}
