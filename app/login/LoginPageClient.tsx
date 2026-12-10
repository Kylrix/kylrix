'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/auth/AuthContext';
import { useUnifiedDrawer } from '@/context/UnifiedDrawerContext';

export default function LoginPageClient() {
  const { user, isLoading } = useAuth();
  const { open } = useUnifiedDrawer();
  const router = useRouter();

  useEffect(() => {
    if (isLoading) return;
    if (user?.$id) {
      router.replace('/app');
      return;
    }
    open('login', { mode: 'sign-in' });
  }, [isLoading, user, open, router]);

  return <div aria-hidden className="min-h-[60vh]" />;
}
