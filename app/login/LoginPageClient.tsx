'use client';

import dynamic from 'next/dynamic';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/auth/AuthContext';
import { useUnifiedDrawer } from '@/context/UnifiedDrawerContext';

const InlineLogin = dynamic(
  () =>
    import('@/components/overlays/LoginDrawer').then((mod) => {
      function InlineLoginPanel() {
        return <mod.LoginDrawer inline />;
      }
      return InlineLoginPanel;
    }),
  {
    ssr: false,
    loading: () => (
      <div className="w-full max-w-[480px] mx-auto rounded-[24px] border border-white/10 bg-[#161412] p-8">
        <div className="h-6 w-40 rounded bg-white/10 animate-pulse mx-auto" />
      </div>
    ),
  },
);

export default function LoginPageClient() {
  const router = useRouter();
  const { close } = useUnifiedDrawer();
  const { user, isLoading } = useAuth();

  useEffect(() => {
    close();
  }, [close]);

  useEffect(() => {
    if (!isLoading && user) {
      router.replace('/app');
    }
  }, [isLoading, user, router]);

  if (isLoading || user) {
    return (
      <div className="flex justify-center px-4 pt-2 pb-16">
        <div className="w-full max-w-[480px] mx-auto rounded-[24px] border border-white/10 bg-[#161412] p-8">
          <div className="h-6 w-40 rounded bg-white/10 animate-pulse mx-auto" />
        </div>
      </div>
    );
  }

  return (
    <div className="flex justify-center px-4 pt-2 pb-16">
      <InlineLogin />
    </div>
  );
}
