'use client';

import { useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { Flex, Spin } from 'antd';
import { useSuperAdminAuthStore } from '@/store/useSuperAdminAuthStore';
import { refreshSuperAdminSession } from '@/services/api/superAdminAxios';

export default function SuperAdminAuthGuard({ children }) {
  const router = useRouter();
  const isAuthenticated = useSuperAdminAuthStore((s) => s.isAuthenticated);
  const authStatus = useSuperAdminAuthStore((s) => s.authStatus);
  const setAuthStatus = useSuperAdminAuthStore((s) => s.setAuthStatus);
  const startedRef = useRef(false);

  useEffect(() => {
    if (isAuthenticated) return;
    if (authStatus === 'unauthenticated') {
      router.replace('/super-admin/login');
      return;
    }
    if (!startedRef.current && authStatus === 'idle') {
      startedRef.current = true;
      setAuthStatus('loading');
      refreshSuperAdminSession().then((tok) => {
        if (!tok) {
          router.replace('/super-admin/login');
        }
      });
    }
  }, [isAuthenticated, authStatus, setAuthStatus, router]);

  if (!isAuthenticated) {
    return (
      <Flex align="center" justify="center" style={{ minHeight: '100vh' }}>
        <Spin size="large" />
      </Flex>
    );
  }

  return children;
}
