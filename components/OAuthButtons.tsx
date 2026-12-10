'use client';

import { useEffect, useState } from 'react';
import Image from 'next/image';
import { getEnabledOAuthProvidersAction } from '@/lib/actions/auth-actions';

interface OAuthButtonsProps {
  disabled?: boolean;
  lastUsed?: string | null;
}

function getTargetRoute() {
  let targetPath = '/app';
  if (typeof document !== 'undefined') {
    const match = document.cookie.match(/(?:^|; )kylrix_last_route=([^;]*)/);
    if (match && match[1]) {
      try {
        const decoded = decodeURIComponent(match[1]);
        if (
          decoded &&
          decoded !== '/' &&
          decoded !== '/landing' &&
          !decoded.startsWith('/login') &&
          !decoded.startsWith('/connect')
        ) {
          targetPath = decoded;
        }
      } catch {}
    }
  }
  return targetPath;
}

export default function OAuthButtons({ disabled, lastUsed }: OAuthButtonsProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [enabled, setEnabled] = useState<boolean | null>(null);

  useEffect(() => {
    let active = true;
    getEnabledOAuthProvidersAction()
      .then((res) => {
        if (active) setEnabled(res.success && res.providers.includes('agentid'));
      })
      .catch(() => {
        if (active) setEnabled(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleLogin = async () => {
    setLoading(true);
    setError(null);
    try {
      const { authClient } = await import('@/lib/auth/better-auth-client');
      const targetRoute = getTargetRoute();
      const res = await authClient.signIn.social({
        provider: 'agentid',
        callbackURL: `${window.location.origin}${targetRoute}?auth=success`,
      });
      if (res?.error) {
        throw new Error(res.error.message || 'AgentID sign-in failed');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AgentID sign-in failed');
      setLoading(false);
    }
  };

  if (enabled === null) {
    return (
      <div className="h-[52px] w-full flex items-center justify-center rounded-2xl border border-[#34322F]">
        <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-current opacity-60" />
      </div>
    );
  }

  if (!enabled) return null;

  const isLastUsed = typeof lastUsed === 'string' && lastUsed.toLowerCase() === 'agentid';

  return (
    <div className="space-y-3">
      {error && (
        <div className="p-4 rounded-2xl bg-red-500/10 border border-red-500/20 text-red-400 text-sm font-semibold font-satoshi">
          <span className="block font-black text-base mb-1">Authentication Error</span>
          {error}
        </div>
      )}

      <button
        type="button"
        onClick={handleLogin}
        disabled={disabled || loading}
        className={`w-full flex items-center justify-between px-5 rounded-2xl border transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
          isLastUsed
            ? 'h-[60px] border-white/30 bg-white/5 shadow-lg shadow-white/5'
            : 'h-[52px] border-[#34322F] hover:bg-white/[0.04] hover:border-white/20'
        }`}
      >
        <div className="flex items-center gap-3 font-extrabold text-sm text-white font-satoshi">
          {loading ? (
            <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-white" />
          ) : (
            <Image
              src="/brand/agentid-white.svg"
              alt=""
              width={20}
              height={20}
              unoptimized
              className="h-5 w-auto flex-shrink-0"
            />
          )}
          <span>Continue with AgentID</span>
        </div>
        {isLastUsed && (
          <span className="text-[10px] font-black uppercase tracking-wider opacity-60">
            Last Used
          </span>
        )}
      </button>
    </div>
  );
}
