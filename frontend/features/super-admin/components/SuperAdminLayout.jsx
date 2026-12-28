'use client';

import { usePathname, useRouter } from 'next/navigation';
import {
  Button,
  Layout,
  Menu,
  Space,
  Tag,
  Typography,
} from 'antd';
import {
  AlertOutlined,
  AuditOutlined,
  CloudServerOutlined,
  DashboardOutlined,
  GlobalOutlined,
  LogoutOutlined,
  MailOutlined,
  SafetyOutlined,
  TeamOutlined,
  UserOutlined,
} from '@ant-design/icons';
import { useSuperAdminAuthStore } from '@/store/useSuperAdminAuthStore';
import { superAdminService } from '@/services/api/superAdminService';
import SuperAdminAuthGuard from './SuperAdminAuthGuard';

const { Sider, Header, Content } = Layout;

const PLATFORM_MENU_ITEMS = [
  { key: '/super-admin/dashboard', icon: <DashboardOutlined />, label: 'Dashboard' },
  { key: '/super-admin/organizations', icon: <TeamOutlined />, label: 'Organizations' },
  { key: '/super-admin/users', icon: <UserOutlined />, label: 'Users' },
  { key: '/super-admin/campaigns', icon: <MailOutlined />, label: 'Campaigns' },
  { key: '/super-admin/smtp', icon: <CloudServerOutlined />, label: 'SMTP & Queues' },
  { key: '/super-admin/domains', icon: <GlobalOutlined />, label: 'Domains & IP' },
  { key: '/super-admin/abuse', icon: <AlertOutlined />, label: 'Abuse & Security' },
  { key: '/super-admin/system', icon: <SafetyOutlined />, label: 'System Health' },
  { key: '/super-admin/security', icon: <SafetyOutlined />, label: 'Security & MFA' },
  { key: '/super-admin/audit-logs', icon: <AuditOutlined />, label: 'Audit Logs' },
];

export default function SuperAdminLayout({ children }) {
  const pathname = usePathname();
  const router = useRouter();
  const admin = useSuperAdminAuthStore((s) => s.admin);
  const clearSession = useSuperAdminAuthStore((s) => s.clearSession);

  const handleLogout = async () => {
    try {
      await superAdminService.logout();
    } catch {}
    clearSession();
    router.replace('/super-admin/login');
  };

  return (
    <SuperAdminAuthGuard>
      <Layout style={{ minHeight: '100vh' }}>
        <Sider width={240} breakpoint="lg" collapsedWidth={64} theme="dark">
          <div style={{ padding: '16px 20px', borderBottom: '1px solid rgba(255,255,255,0.1)' }}>
            <Typography.Text strong style={{ color: '#fff', fontSize: 15 }}>
              MailPulse Platform
            </Typography.Text>
            <div>
              <Tag color="volcano" style={{ marginTop: 4 }}>
                Super Admin
              </Tag>
            </div>
          </div>
          <Menu
            theme="dark"
            mode="inline"
            selectedKeys={[pathname]}
            items={PLATFORM_MENU_ITEMS}
            onClick={({ key }) => router.push(key)}
          />
        </Sider>

        <Layout>
          <Header
            style={{
              background: '#fff',
              padding: '0 24px',
              borderBottom: '1px solid #f0f0f0',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <Space>
              <Typography.Text strong>Platform Administration</Typography.Text>
              <Tag color="blue">{admin?.role || 'PLATFORM'}</Tag>
            </Space>
            <Space>
              <Typography.Text type="secondary">
                {admin ? `${admin.firstName} ${admin.lastName} (${admin.email})` : ''}
              </Typography.Text>
              <Button icon={<LogoutOutlined />} onClick={handleLogout}>
                Sign Out
              </Button>
            </Space>
          </Header>
          <Content style={{ padding: 24 }}>{children}</Content>
        </Layout>
      </Layout>
    </SuperAdminAuthGuard>
  );
}
