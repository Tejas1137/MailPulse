export const QUEUE_NAMES = {
  EMAIL_CAMPAIGN: 'email-campaign-queue',
  EMAIL_SCHEDULING: 'email-scheduling-queue',
  CONTACT_IMPORT: 'contact-import-queue',
  EMAIL_VERIFICATION: 'email-verification-queue',
  CAMPAIGN_SEND: 'campaign-send-queue',
  CAMPAIGN_RECIPIENT: 'campaign-recipient-queue',
  CAMPAIGN_SCHEDULE: 'campaign-schedule-queue',
  CAMPAIGN_EVENTS: 'campaign-events-queue',
  AUTOMATION_EXECUTION: 'automation-execution-queue',
  WEBHOOK_DELIVERY: 'webhook-delivery-queue',
};

export const JOB_NAMES = {
  FOUNDATION_TEST: 'foundation-test-job',
};

export const DEFAULT_JOB_OPTIONS = {
  attempts: 3,
  backoff: {
    type: 'exponential',
    delay: 1000,
  },
  removeOnComplete: {
    age: 3600,
    count: 100,
  },
  removeOnFail: {
    age: 86400,
    count: 500,
  },
};
