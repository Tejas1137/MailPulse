'use client';

import { useState } from 'react';
import {
  Avatar,
  Badge,
  Button,
  Dropdown,
  Flex,
  Layout,
  Space,
  Tag,
  Tooltip,
  Typography,
  App,
} from 'antd';
import {
  BellOutlined,
  LogoutOutlined,
  MenuFoldOutlined,
  MenuUnfoldOutlined,
  SettingOutlined,
  TeamOutlined,
  UserOutlined,
} from '@ant-design/icons';
import { useRouter } from 'next/navigation';
import { ROUTES } from '@/constants/routes';
import { env } from '@/config/env';
import { useAuthStore } from '@/store/useAuthStore';
import { logoutAllSessions, logoutUser } from '@/services/api/authService';

const { Header: AntHeader } = Layout;

export default function Header({ isDesktop, collapsed, onToggleSidebar, onOpenMobileMenu }) {
  const router = useRouter();
  const { notification } = App.useApp();
  const user = useAuthStore((state) => state.user);
  const organization = useAuthStore((state) => state.organization);
  const membership = useAuthStore((state) => state.membership);
  const clearSession = useAuthStore((state) => state.clearSession);
  const [loggingOut, setLoggingOut] = useState(false);

  const displayName = user
    ? [user.firstName, user.lastName].filter(Boolean).join(' ').trim() || user.email
    : 'User';

  const handleNotificationsClick = () => {
    notification.info({
      title: 'Notifications',
      description: 'No new alerts right now.',
      placement: 'topRight',
    });
  };

  const handleLogout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);

    try {
      await logoutUser();
    } catch {
      // Clear client state even if the session was already revoked or expired.
    } finally {
      clearSession();
      setLoggingOut(false);
      router.replace(ROUTES.LOGIN);
    }
  };

  const handleLogoutAll = async () => {
    if (loggingOut) return;
    setLoggingOut(true);

    try {
      await logoutAllSessions();
      notification.success({
        title: 'Signed out of all sessions',
        description: 'All active sessions for your account have been revoked.',
        placement: 'topRight',
      });
    } catch {
      notification.warning({
        title: 'Session ended',
        description: 'Your local session has been cleared. Please sign in again.',
        placement: 'topRight',
      });
    } finally {
      clearSession();
      setLoggingOut(false);
      router.replace(ROUTES.LOGIN);
    }
  };

  const userMenuItems = [
    {
      key: 'identity',
      disabled: true,
      label: (
        <Space orientation="vertical" size={0}>
          <Typography.Text strong>{displayName}</Typography.Text>
          {user?.email ? (
            <Typography.Text type="secondary">{user.email}</Typography.Text>
          ) : null}
          {organization?.name ? (
            <Space size="small">
              <TeamOutlined />
              <Typography.Text type="secondary">{organization.name}</Typography.Text>
              {membership?.role?.name ? (
                <Tag color="geekblue">{membership.role.name}</Tag>
              ) : null}
            </Space>
          ) : null}
        </Space>
      ),
    },
    {
      type: 'divider',
    },
    {
      key: 'settings',
      icon: <SettingOutlined />,
      label: 'Settings',
      onClick: () => router.push(ROUTES.SETTINGS),
    },
    {
      type: 'divider',
    },
    {
      key: 'logout',
      icon: <LogoutOutlined />,
      label: 'Sign Out',
      disabled: loggingOut,
      onClick: handleLogout,
    },
    {
      key: 'logout-all',
      icon: <LogoutOutlined />,
      danger: true,
      label: 'Sign Out All Devices',
      disabled: loggingOut,
      onClick: handleLogoutAll,
    },
  ];

  return (
    <AntHeader>
      <Flex align="center" justify="space-between">
        <Space size="middle" align="center">
          <Tooltip title={isDesktop ? (collapsed ? 'Expand sidebar' : 'Collapse sidebar') : 'Open navigation'}>
            <Button
              type="text"
              icon={isDesktop ? (collapsed ? <MenuUnfoldOutlined /> : <MenuFoldOutlined />) : <MenuUnfoldOutlined />}
              onClick={isDesktop ? onToggleSidebar : onOpenMobileMenu}
              aria-label="Toggle navigation menu"
            />
          </Tooltip>
          <Typography.Text strong>{organization?.name || env.appName}</Typography.Text>
        </Space>

        <Space size="middle" align="center">
          <Tooltip title="Notifications">
            <Badge dot={false}>
              <Button
                type="text"
                icon={<BellOutlined />}
                onClick={handleNotificationsClick}
                aria-label="View notifications"
              />
            </Badge>
          </Tooltip>

          <Dropdown menu={{ items: userMenuItems }} trigger={['click']} placement="bottomRight">
            <Button type="text" aria-label="User profile menu">
              <Space size="small">
                <Avatar size="small" icon={<UserOutlined />} />
                {isDesktop ? <Typography.Text>{displayName}</Typography.Text> : null}
              </Space>
            </Button>
          </Dropdown>
        </Space>
      </Flex>
    </AntHeader>
  );
}
