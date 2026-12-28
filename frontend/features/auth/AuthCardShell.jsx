'use client';

import Link from 'next/link';
import { Avatar, Button, Card, Col, Divider, Flex, Layout, Row, Space, Typography } from 'antd';
import { MailOutlined } from '@ant-design/icons';
import { env } from '@/config/env';
import { ROUTES } from '@/constants/routes';

const { Header, Content, Footer } = Layout;

export default function AuthCardShell({ title, subtitle, icon, children }) {
  return (
    <Layout>
      <Header>
        <Flex align="center" justify="space-between">
          <Link href={ROUTES.HOME}>
            <Space size="small">
              <Avatar shape="square" icon={<MailOutlined />} />
              <Typography.Text strong>{env.appName}</Typography.Text>
            </Space>
          </Link>
          <Link href={ROUTES.HOME}>
            <Button type="link">Home</Button>
          </Link>
        </Flex>
      </Header>

      <Content>
        <Row justify="center">
          <Col xs={22} sm={18} md={14} lg={10} xl={8}>
            <Divider plain />
            <Card>
              <Flex vertical gap="large">
                <Flex vertical align="center" gap="small">
                  {icon ? <Avatar size="large" icon={icon} /> : null}
                  {title ? (
                    <Typography.Title level={3}>{title}</Typography.Title>
                  ) : null}
                  {subtitle ? (
                    <Typography.Text type="secondary">{subtitle}</Typography.Text>
                  ) : null}
                </Flex>
                {children}
              </Flex>
            </Card>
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
  );
}
