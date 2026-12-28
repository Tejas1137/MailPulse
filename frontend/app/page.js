'use client';

import Link from 'next/link';
import {
  Avatar,
  Button,
  Card,
  Col,
  Divider,
  Flex,
  Layout,
  Row,
  Space,
  Typography,
} from 'antd';
import {
  ArrowRightOutlined,
  BarChartOutlined,
  LockOutlined,
  MailOutlined,
  SendOutlined,
  TeamOutlined,
  UserAddOutlined,
} from '@ant-design/icons';
import { ROUTES } from '@/constants/routes';
import { env } from '@/config/env';

const { Header, Content, Footer } = Layout;

export default function HomePage() {
  return (
    <Layout>
      <Header>
        <Flex align="center" justify="space-between">
          <Space size="small">
            <Avatar shape="square" icon={<MailOutlined />} />
            <Typography.Text strong>{env.appName}</Typography.Text>
          </Space>
          <Space size="small">
            <Link href={ROUTES.LOGIN}>
              <Button type="text">Sign In</Button>
            </Link>
            <Link href={ROUTES.REGISTER}>
              <Button type="primary" icon={<ArrowRightOutlined />}>
                Get Started
              </Button>
            </Link>
          </Space>
        </Flex>
      </Header>

      <Content>
        <Row justify="center">
          <Col xs={22} sm={20} md={18} lg={16} xl={14}>
            <Divider />
            <Row gutter={[24, 24]} align="middle">
              <Col xs={24} lg={13}>
                <Flex vertical gap="middle">
                  <Typography.Title level={1}>
                    Reach your audience with smarter email marketing
                  </Typography.Title>
                  <Typography.Paragraph type="secondary">
                    Plan email campaigns, organize contacts and audiences, manage reusable
                    templates, and collaborate securely across your organization workspace.
                  </Typography.Paragraph>
                  <Space orientation="vertical" size="small">
                    <Space>
                      <SendOutlined />
                      <Typography.Text>Manage email campaigns and reusable templates</Typography.Text>
                    </Space>
                    <Space>
                      <TeamOutlined />
                      <Typography.Text>Collaborate with role-based organization teams</Typography.Text>
                    </Space>
                    <Space>
                      <BarChartOutlined />
                      <Typography.Text>Track campaign activity and audience growth</Typography.Text>
                    </Space>
                  </Space>
                  <Space wrap>
                    <Link href={ROUTES.REGISTER}>
                      <Button type="primary" size="large" icon={<UserAddOutlined />}>
                        Create Free Workspace
                      </Button>
                    </Link>
                    <Link href={ROUTES.LOGIN}>
                      <Button size="large">Sign In</Button>
                    </Link>
                  </Space>
                </Flex>
              </Col>

              <Col xs={24} lg={11}>
                <Card
                  title={
                    <Space>
                      <LockOutlined />
                      <span>Access Your Workspace</span>
                    </Space>
                  }
                >
                  <Flex vertical gap="middle">
                    <Typography.Paragraph type="secondary">
                      Sign in to your organization workspace or create a new account to get
                      started.
                    </Typography.Paragraph>
                    <Link href={ROUTES.LOGIN}>
                      <Button type="primary" size="large" block icon={<LockOutlined />}>
                        Sign In
                      </Button>
                    </Link>
                    <Link href={ROUTES.REGISTER}>
                      <Button size="large" block icon={<UserAddOutlined />}>
                        Create an Account
                      </Button>
                    </Link>
                    <Divider plain />
                    <Flex justify="center">
                      <Link href={ROUTES.FORGOT_PASSWORD}>Forgot your password?</Link>
                    </Flex>
                  </Flex>
                </Card>
              </Col>
            </Row>
            <Divider />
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
