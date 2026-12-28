'use client';

import { Col, Divider, Flex, Grid, Layout, Row, Typography } from 'antd';
import { env } from '@/config/env';
import { useAppStore } from '@/store/useAppStore';
import AuthGuard from '@/features/auth/AuthGuard';
import Sidebar from './Sidebar';
import Header from './Header';

const { Content, Footer } = Layout;

export default function AppLayout({ children }) {
  const screens = Grid.useBreakpoint();
  const isDesktop = screens.lg !== false;

  const {
    sidebarCollapsed,
    mobileDrawerOpen,
    toggleSidebar,
    setSidebarCollapsed,
    setMobileDrawerOpen,
  } = useAppStore();

  return (
    <AuthGuard>
      <Layout hasSider={isDesktop}>
        <Sidebar
          isDesktop={isDesktop}
          collapsed={sidebarCollapsed}
          mobileOpen={mobileDrawerOpen}
          onCollapse={setSidebarCollapsed}
          onMobileClose={() => setMobileDrawerOpen(false)}
        />
        <Layout>
          <Header
            isDesktop={isDesktop}
            collapsed={sidebarCollapsed}
            onToggleSidebar={toggleSidebar}
            onOpenMobileMenu={() => setMobileDrawerOpen(true)}
          />
          <Content>
            <Row justify="center">
              <Col xs={23} sm={23} md={23} lg={23} xl={23}>
                <Divider titlePlacement="left" plain />
                {children}
                <Divider plain />
              </Col>
            </Row>
          </Content>
          <Footer>
            <Flex justify="center">
              <Typography.Text type="secondary">
                {env.appName} · Email Marketing Platform
              </Typography.Text>
            </Flex>
          </Footer>
        </Layout>
      </Layout>
    </AuthGuard>
  );
}
