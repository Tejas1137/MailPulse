'use client';

import { useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { Flex, Layout, Spin, Typography } from 'antd';
import { useAuthStore } from '@/store/useAuthStore';
import { refreshAccessToken } from '@/services/api/axiosInstance';
import { ROUTES } from '@/constants/routes';

const { Content } = Layout;

/**
 * Protects authenticated workspace routes on the client side.
 *
 * Security note: Backend JwtAuthGuard and organization membership checks remain
 * the authoritative security boundary. This guard ensures unauthenticated users
 * are redirected to /login and restores sessions strictly via HttpOnly cookies.
 */
export default function AuthGuard({ children }) {
  const router = useRouter();
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const authStatus = useAuthStore((state) => state.authStatus);
  const setAuthStatus = useAuthStore((state) => state.setAuthStatus);
  const bootstrapStartedRef = useRef(false);

  useEffect(() => {
    if (isAuthenticated || bootstrapStartedRef.current) {
      return;
    }

    if (authStatus === 'idle') {
      bootstrapStartedRef.current = true;
      setAuthStatus('loading');
      refreshAccessToken();
    }
  }, [authStatus, isAuthenticated, setAuthStatus]);

  useEffect(() => {
    if (authStatus === 'unauthenticated') {
      router.replace(ROUTES.LOGIN);
    }
  }, [authStatus, router]);

  if (isAuthenticated) {
    return children;
  }

  return (
    <Layout>
      <Content>
        <Flex vertical align="center" justify="center" gap="middle">
          <Spin size="large" />
          <Typography.Text type="secondary">
            {authStatus === 'unauthenticated'
              ? 'Redirecting to sign in...'
              : 'Checking your session...'}
          </Typography.Text>
        </Flex>
      </Content>
    </Layout>
  );
}
