'use client';

import { useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Checkbox,
  DatePicker,
  Form,
  Input,
  InputNumber,
  Radio,
  Result,
  Select,
  Space,
  Typography,
} from 'antd';
import dayjs from 'dayjs';

const { Title, Paragraph } = Typography;

/**
 * Shared safe renderer used by both the FormBuilder live preview and the
 * unauthenticated hosted page `/f/[slug]`.
 * Renders zero arbitrary HTML and zero executable JS.
 */
export default function PublicFormRenderer({
  formConfig,
  onSubmit = null,
  submitting = false,
  previewMode = false,
  submitResult = null,
  submitError = null,
}) {
  const [form] = Form.useForm();
  const [consentChecked, setConsentChecked] = useState(false);
  const [honeypot, setHoneypot] = useState('');

  if (!formConfig) return null;

  const fields = Array.isArray(formConfig.fieldsConfig) ? formConfig.fieldsConfig : [];
  const consentCfg = formConfig.consentConfig || {};
  const styleCfg = formConfig.styleConfig || {};
  const primaryColor = styleCfg.primaryColor || '#4F46E5';
  const backgroundColor = styleCfg.backgroundColor || '#FFFFFF';
  const borderRadius = typeof styleCfg.borderRadius === 'number' ? styleCfg.borderRadius : 12;
  const maxWidth = typeof styleCfg.maxWidth === 'number' ? styleCfg.maxWidth : 560;
  const buttonFullWidth = styleCfg.buttonFullWidth !== false;

  if (submitResult?.accepted) {
    return (
      <Card
        style={{
          width: '100%',
          maxWidth,
          margin: '0 auto',
          backgroundColor,
          borderRadius,
        }}
      >
        <Result
          status="success"
          title="Thank you!"
          subTitle={submitResult.message || 'Your submission has been received.'}
          extra={
            submitResult.doubleOptInPending ? (
              <Alert
                type="info"
                showIcon
                title="Confirmation Pending"
                description="Double opt-in email confirmation is pending while outbound SMTP delivery is disabled."
              />
            ) : null
          }
        />
      </Card>
    );
  }

  const handleFinish = async (rawValues) => {
    if (previewMode || !onSubmit) return;
    const values = { ...rawValues };
    // Serialize Day.js date objects cleanly
    for (const f of fields) {
      if (f.type === 'DATE' && values[f.key] && dayjs.isDayjs(values[f.key])) {
        values[f.key] = values[f.key].format('YYYY-MM-DD');
      }
    }
    const payload = {
      values,
      consentAccepted: Boolean(consentCfg.enabled && consentChecked),
      ...(honeypot ? { [formConfig.honeypotFieldName || '_mp_website']: honeypot } : {}),
    };
    await onSubmit(payload);
  };

  return (
    <Card
      style={{
        width: '100%',
        maxWidth,
        margin: '0 auto',
        backgroundColor,
        borderRadius,
        boxShadow: '0 4px 20px rgba(15, 23, 42, 0.06)',
      }}
    >
      <Space orientation="vertical" size={12} style={{ width: '100%' }}>
        {formConfig.heading ? (
          <Title level={3} style={{ margin: 0, color: '#0F172A' }}>
            {formConfig.heading}
          </Title>
        ) : null}
        {formConfig.description ? (
          <Paragraph type="secondary" style={{ margin: 0 }}>
            {formConfig.description}
          </Paragraph>
        ) : null}

        {submitError ? (
          <Alert type="error" showIcon title="Submission Error" description={submitError} />
        ) : null}

        <Form form={form} layout="vertical" onFinish={handleFinish}>
          {/* Hidden honeypot field to trap automated bots */}
          <div style={{ position: 'absolute', left: '-10000px', top: 'auto', width: 1, height: 1, overflow: 'hidden' }} aria-hidden="true">
            <label htmlFor="mp-hp-field">Website</label>
            <input
              id="mp-hp-field"
              type="text"
              tabIndex={-1}
              autoComplete="off"
              value={honeypot}
              onChange={(e) => setHoneypot(e.target.value)}
            />
          </div>

          {fields.map((field) => {
            const rules = [];
            if (field.required) {
              if (field.type === 'CHECKBOX') {
                rules.push({
                  validator: (_, value) =>
                    value === true ? Promise.resolve() : Promise.reject(new Error(`${field.label} is required.`)),
                });
              } else {
                rules.push({ required: true, message: `${field.label} is required.` });
              }
            }
            if (field.type === 'EMAIL') {
              rules.push({ type: 'email', message: 'Please enter a valid email address.' });
            }

            if (field.type === 'CHECKBOX') {
              return (
                <Form.Item key={field.key} name={field.key} valuePropName="checked" rules={rules}>
                  <Checkbox>{field.label}</Checkbox>
                </Form.Item>
              );
            }

            let control = <Input placeholder={field.placeholder || undefined} />;
            if (field.type === 'EMAIL') {
              control = <Input type="email" placeholder={field.placeholder || 'you@company.com'} />;
            } else if (field.type === 'PHONE') {
              control = <Input type="tel" placeholder={field.placeholder || '+1 555 000 0000'} />;
            } else if (field.type === 'NUMBER') {
              control = <InputNumber style={{ width: '100%' }} placeholder={field.placeholder || undefined} />;
            } else if (field.type === 'DATE') {
              control = <DatePicker style={{ width: '100%' }} />;
            } else if (field.type === 'TEXTAREA') {
              control = <Input.TextArea rows={3} placeholder={field.placeholder || undefined} />;
            } else if (field.type === 'DROPDOWN') {
              control = (
                <Select
                  placeholder={field.placeholder || 'Select an option'}
                  options={(field.options || []).map((opt) => ({ value: opt, label: opt }))}
                />
              );
            } else if (field.type === 'RADIO') {
              control = (
                <Radio.Group
                  options={(field.options || []).map((opt) => ({ value: opt, label: opt }))}
                />
              );
            }

            return (
              <Form.Item key={field.key} name={field.key} label={field.label} rules={rules}>
                {control}
              </Form.Item>
            );
          })}

          {consentCfg.enabled ? (
            <Form.Item
              name="_consentAccepted"
              valuePropName="checked"
              rules={
                consentCfg.required
                  ? [
                      {
                        validator: (_, val) =>
                          val === true
                            ? Promise.resolve()
                            : Promise.reject(new Error('Consent is required to submit.')),
                      },
                    ]
                  : []
              }
            >
              <Checkbox
                checked={consentChecked}
                onChange={(e) => setConsentChecked(e.target.checked)}
              >
                {consentCfg.checkboxText || 'I agree to receive marketing emails.'}
              </Checkbox>
            </Form.Item>
          ) : null}

          <Form.Item style={{ marginBottom: 0 }}>
            <Button
              type="primary"
              htmlType={previewMode ? 'button' : 'submit'}
              loading={submitting}
              block={buttonFullWidth}
              style={{
                backgroundColor: primaryColor,
                borderColor: primaryColor,
                borderRadius: Math.min(12, borderRadius),
              }}
            >
              {formConfig.submitButtonLabel || 'Subscribe'}
            </Button>
          </Form.Item>
        </Form>
      </Space>
    </Card>
  );
}
