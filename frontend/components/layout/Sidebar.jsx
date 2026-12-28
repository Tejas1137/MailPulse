'use client';

import { createElement } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { Avatar, ConfigProvider, Divider, Drawer, Flex, Layout, Menu, Typography } from 'antd';
import { MailOutlined } from '@ant-design/icons';
import { NAVIGATION_ITEMS } from '@/constants/navigation';
import { ROUTES } from '@/constants/routes';
import { env } from '@/config/env';

const { Sider } = Layout;

function BrandMark({ collapsed }) {
  return (
    <Flex align="center" justify={collapsed ? 'center' : 'flex-start'} gap="small">
      <Avatar shape="square" size="default" icon={<MailOutlined />} />
      {!collapsed ? (
        <Typography.Text strong ellipsis>
          {env.appName}
        </Typography.Text>
      ) : null}
    </Flex>
  );
}

function flattenNavKeys(items) {
  const keys = [];
  for (const item of items) {
    if (Array.isArray(item.children) && item.children.length > 0) {
      for (const child of item.children) {
        keys.push({ key: child.key, parentKey: item.key });
      }
    } else {
      keys.push({ key: item.key, parentKey: null });
    }
  }
  return keys;
}

function NavigationMenu({ pathname, onSelect }) {
  const menuItems = NAVIGATION_ITEMS.map((item) => {
    if (Array.isArray(item.children) && item.children.length > 0) {
      return {
        key: item.key,
        icon: createElement(item.icon),
        label: item.label,
        children: item.children.map((child) => ({
          key: child.key,
          icon: createElement(child.icon),
          label: child.label,
        })),
      };
    }

    return {
      key: item.key,
      icon: createElement(item.icon),
      label: item.label,
    };
  });

  const flat = flattenNavKeys(NAVIGATION_ITEMS);
  // Longest-prefix match ensures /audience/lists beats /audience.
  const matched = flat
    .filter((entry) => pathname === entry.key || pathname.startsWith(`${entry.key}/`))
    .sort((a, b) => b.key.length - a.key.length)[0];
  const selectedKey = matched ? matched.key : ROUTES.DASHBOARD;
  const defaultOpenKeys = matched?.parentKey ? [matched.parentKey] : [];

  return (
    <Menu
      theme="dark"
      mode="inline"
      selectedKeys={[selectedKey]}
      defaultOpenKeys={defaultOpenKeys}
      items={menuItems}
      onClick={({ key }) => onSelect(key)}
    />
  );
}

export default function Sidebar({
  isDesktop,
  collapsed,
  mobileOpen,
  onCollapse,
  onMobileClose,
}) {
  const pathname = usePathname();
  const router = useRouter();

  const handleNavigate = (key) => {
    router.push(key);
    if (!isDesktop && onMobileClose) {
      onMobileClose();
    }
  };

  if (!isDesktop) {
    return (
      <ConfigProvider
        theme={{
          token: {
            colorText: '#F8FAFC',
            colorIcon: '#CBD5E1',
          },
          components: {
            Drawer: {
              colorBgElevated: '#0F172A',
            },
          },
        }}
      >
        <Drawer
          placement="left"
          open={mobileOpen}
          onClose={onMobileClose}
          closable
          size="default"
          title={<BrandMark collapsed={false} />}
        >
          <NavigationMenu pathname={pathname} onSelect={handleNavigate} />
        </Drawer>
      </ConfigProvider>
    );
  }

  return (
    <ConfigProvider
      theme={{
        token: {
          colorText: '#F8FAFC',
        },
        components: {
          Divider: {
            colorSplit: '#1E293B',
          },
        },
      }}
    >
      <Sider
        collapsible
        collapsed={collapsed}
        onCollapse={onCollapse}
        width={248}
        collapsedWidth={76}
        theme="dark"
      >
        <Flex vertical gap="small">
          <Divider plain={false}>
            <BrandMark collapsed={collapsed} />
          </Divider>
          <NavigationMenu pathname={pathname} onSelect={handleNavigate} />
        </Flex>
      </Sider>
    </ConfigProvider>
  );
}
