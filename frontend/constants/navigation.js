import {
  DashboardOutlined,
  MailOutlined,
  ContactsOutlined,
  TeamOutlined,
  UnorderedListOutlined,
  FilterOutlined,
  TagsOutlined,
  ProfileOutlined,
  SafetyCertificateOutlined,
  FileTextOutlined,
  BranchesOutlined,
  FormOutlined,
  LayoutOutlined,
  BarChartOutlined,
  ApiOutlined,
  CreditCardOutlined,
  SettingOutlined,
  AppstoreOutlined,
} from '@ant-design/icons';
import { ROUTES } from './routes';

export const NAVIGATION_ITEMS = [
  { key: ROUTES.DASHBOARD, label: 'Dashboard', icon: DashboardOutlined },
  { key: ROUTES.CAMPAIGNS, label: 'Campaigns', icon: MailOutlined },
  {
    key: 'audience-group',
    label: 'Audience',
    icon: TeamOutlined,
    children: [
      { key: ROUTES.AUDIENCE, label: 'Overview', icon: AppstoreOutlined },
      { key: ROUTES.CONTACTS, label: 'Contacts', icon: ContactsOutlined },
      { key: ROUTES.AUDIENCE_LISTS, label: 'Contact Lists', icon: UnorderedListOutlined },
      { key: ROUTES.AUDIENCE_SEGMENTS, label: 'Segments', icon: FilterOutlined },
      { key: ROUTES.AUDIENCE_TAGS, label: 'Tags', icon: TagsOutlined },
      { key: ROUTES.AUDIENCE_CUSTOM_FIELDS, label: 'Custom Fields', icon: ProfileOutlined },
      { key: ROUTES.AUDIENCE_EMAIL_VERIFIER, label: 'Email Verifier', icon: SafetyCertificateOutlined },
    ],
  },
  { key: ROUTES.TEMPLATES, label: 'Email Templates', icon: FileTextOutlined },
  { key: ROUTES.AUTOMATIONS, label: 'Automations', icon: BranchesOutlined },
  { key: ROUTES.FORMS, label: 'Forms', icon: FormOutlined },
  { key: ROUTES.LANDING_PAGES, label: 'Landing Pages', icon: LayoutOutlined },
  { key: ROUTES.REPORTS, label: 'Reports', icon: BarChartOutlined },
  { key: ROUTES.INTEGRATIONS, label: 'Integrations', icon: ApiOutlined },
  { key: ROUTES.BILLING, label: 'Billing', icon: CreditCardOutlined },
  { key: ROUTES.SETTINGS, label: 'Settings', icon: SettingOutlined },
];

function collectRouteLabels(items, acc) {
  for (const item of items) {
    if (Array.isArray(item.children) && item.children.length > 0) {
      acc[ROUTES.AUDIENCE] = 'Audience';
      collectRouteLabels(item.children, acc);
    } else {
      acc[item.key] = item.label;
    }
  }
  return acc;
}

export const ROUTE_LABELS = collectRouteLabels(NAVIGATION_ITEMS, {
  [ROUTES.HOME]: 'Home',
  [ROUTES.AUDIENCE]: 'Audience',
  [ROUTES.AUDIENCE_LISTS]: 'Contact Lists',
  [ROUTES.AUDIENCE_SEGMENTS]: 'Segments',
  [ROUTES.AUDIENCE_TAGS]: 'Tags',
  [ROUTES.AUDIENCE_CUSTOM_FIELDS]: 'Custom Fields',
  [ROUTES.AUDIENCE_EMAIL_VERIFIER]: 'Email Verifier',
  [ROUTES.BILLING]: 'Billing',
  [ROUTES.BILLING_PLANS]: 'Plans',
  [ROUTES.BILLING_USAGE]: 'Usage',
  [ROUTES.BILLING_INVOICES]: 'Invoices',
});
