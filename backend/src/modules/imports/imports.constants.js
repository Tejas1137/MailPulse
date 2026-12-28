export const MAX_IMPORT_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_IMPORT_ROWS = 50000;
export const MAX_IMPORT_COLUMNS = 100;
export const DEFAULT_BATCH_SIZE = 200;
export const MAX_STORED_ERRORS_PER_JOB = 5000;
export const IMPORT_PREVIEW_ROW_COUNT = 10;
export const STAGED_FILE_RETENTION_HOURS = 24;

export const IMPORT_TYPES = [
  'CONTACTS',
  'LIST_MEMBERS',
  'TAG_ASSIGNMENTS',
  'CUSTOM_FIELDS',
];

export const IMPORT_STATUSES = [
  'UPLOADED',
  'QUEUED',
  'PROCESSING',
  'COMPLETED',
  'COMPLETED_WITH_ERRORS',
  'FAILED',
  'CANCELLED',
];

export const CONTACT_IMPORT_MODES = [
  'CREATE_ONLY',
  'SKIP_EXISTING',
  'UPDATE_EXISTING',
  'CREATE_AND_UPDATE',
];

export const ALLOWED_IMPORT_EXTENSIONS = ['.csv', '.xlsx'];

export const ALLOWED_CSV_MIME_TYPES = [
  'text/csv',
  'application/csv',
  'application/vnd.ms-excel',
  'text/plain',
];

export const ALLOWED_XLSX_MIME_TYPES = [
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/octet-stream',
];

export const BLOCKED_IMPORT_EXTENSIONS = [
  '.pdf',
  '.doc',
  '.docx',
  '.xls',
  '.xlsm',
  '.xlsb',
  '.ppt',
  '.pptx',
  '.exe',
  '.js',
  '.sh',
  '.bat',
  '.zip',
  '.html',
  '.svg',
];

export const CONTACT_STANDARD_FIELDS = [
  'email',
  'firstName',
  'lastName',
  'phone',
  'company',
  'jobTitle',
  'country',
  'timezone',
  'consentStatus',
  'consentSource',
];

export const HEADER_ALIASES = {
  email: ['email', 'emailaddress', 'email_address', 'e-mail', 'mail', 'workemail'],
  firstName: ['firstname', 'first_name', 'fname', 'givenname', 'first'],
  lastName: ['lastname', 'last_name', 'lname', 'surname', 'familyname', 'last'],
  phone: ['phone', 'phonenumber', 'phone_number', 'mobile', 'tel', 'telephone'],
  company: ['company', 'companyname', 'company_name', 'organization', 'org', 'business'],
  jobTitle: ['jobtitle', 'job_title', 'title', 'role', 'position'],
  country: ['country', 'countryname', 'region'],
  timezone: ['timezone', 'time_zone', 'tz'],
  consentStatus: ['consentstatus', 'consent_status', 'consent', 'marketingconsent'],
  consentSource: ['consentsource', 'consent_source', 'source', 'optinsource'],
  tagName: ['tag', 'tagname', 'tag_name', 'label', 'category'],
  tagColor: ['color', 'tagcolor', 'tag_color', 'hexcolor'],
  name: ['name', 'fieldname', 'field_name', 'displayname', 'label'],
  key: ['key', 'fieldkey', 'field_key', 'slug', 'code'],
  fieldType: ['fieldtype', 'field_type', 'type', 'datatype'],
  isRequired: ['isrequired', 'is_required', 'required', 'mandatory'],
  options: ['options', 'dropdownoptions', 'choices', 'values'],
};

export const SAMPLE_TEMPLATES = {
  CONTACTS: {
    filename: 'mailpulse-contacts-sample',
    headers: [
      'email',
      'firstName',
      'lastName',
      'phone',
      'company',
      'jobTitle',
      'country',
      'timezone',
      'consentStatus',
      'consentSource',
    ],
    rows: [
      [
        'alex.rivera@example.com',
        'Alex',
        'Rivera',
        '+1-555-0101',
        'Northwind Demo Co',
        'Marketing Director',
        'United States',
        'America/New_York',
        'UNKNOWN',
        '',
      ],
      [
        'priya.sharma@example.com',
        'Priya',
        'Sharma',
        '+91-9876500001',
        'Sunrise Ventures Demo',
        'Growth Lead',
        'India',
        'Asia/Kolkata',
        'GRANTED',
        'website_signup_form',
      ],
    ],
  },
  LIST_MEMBERS: {
    filename: 'mailpulse-list-members-sample',
    headers: ['email'],
    rows: [
      ['alex.rivera@example.com'],
      ['priya.sharma@example.com'],
    ],
  },
  TAG_ASSIGNMENTS: {
    filename: 'mailpulse-tag-assignments-sample',
    headers: ['email', 'tagName', 'tagColor'],
    rows: [
      ['alex.rivera@example.com', 'VIP Customer', '#4F46E5'],
      ['priya.sharma@example.com', 'Webinar Attendee', '#10B981'],
    ],
  },
  CUSTOM_FIELDS: {
    filename: 'mailpulse-custom-fields-sample',
    headers: ['name', 'key', 'fieldType', 'isRequired', 'options'],
    rows: [
      ['Plan Tier', 'plan_tier', 'DROPDOWN', 'false', 'free|starter|growth|enterprise'],
      ['Company Size', 'company_size', 'NUMBER', 'false', ''],
      ['Renewal Date', 'renewal_date', 'DATE', 'false', ''],
      ['Is Decision Maker', 'is_decision_maker', 'BOOLEAN', 'false', ''],
      ['Industry Sector', 'industry_sector', 'TEXT', 'false', ''],
    ],
  },
};

export function getRequiredPermissionForImportType(importType) {
  switch (importType) {
    case 'CONTACTS':
      return 'contacts.import';
    case 'LIST_MEMBERS':
      return 'contact_lists.manage';
    case 'TAG_ASSIGNMENTS':
      return 'tags.manage';
    case 'CUSTOM_FIELDS':
      return 'custom_fields.manage';
    default:
      return 'contacts.import';
  }
}
