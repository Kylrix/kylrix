'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { ShieldCheck, ShieldX, Loader2, UserCheck, Users, ChevronDown, ChevronUp } from 'lucide-react';
import { account } from '@/lib/data';
import { useUnifiedDrawer } from '@/context/UnifiedDrawerContext';
import { isLockedOidcScope, scopeLabel } from '@/lib/oauth2/config';
import { getPublicProductName } from '@/lib/config/product-client';
import { useAuth } from '@/context/auth/AuthContext';

type ConsentRequest = { clientId: string; scopes: string[] };

export function ConsentScreen() {
  const searchParams = useSearchParams();
  const { open: openDrawer } = useUnifiedDrawer();
  const { isAuthenticated, isLoading: authLoading } = useAuth();

  const [loading, setLoading] = useState(true);
  const [acting, setActing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needsSignIn, setNeedsSignIn] = useState(false);
  const [request, setRequest] = useState<ConsentRequest | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [showAllScopes, setShowAllScopes] = useState(false);
  const [accountLabel, setAccountLabel] = useState('');
  const [app, setApp] = useState<{ name: string; tagline: string; logoUri: string } | null>(null);

  const clientIdParam = searchParams.get('client_id') || searchParams.get('clientId');
  const scopeParam = searchParams.get('scope') || 'openid profile email';
  const prompts = useMemo(() => {
    const raw = searchParams.get('prompt') || '';
    return raw.split(/\s+/).filter(Boolean);
  }, [searchParams]);

  const forceAccountSelect = prompts.includes('select_account');

  useEffect(() => {
    if (forceAccountSelect && isAuthenticated && !request) {
      setNeedsSignIn(true);
    }
  }, [forceAccountSelect, isAuthenticated, request]);

  const bootstrap = useCallback(async () => {
    setLoading(true);
    setError(null);
    setNeedsSignIn(false);
    try {
      if (!clientIdParam) {
        setError('This permission request is incomplete. Open it again from the app.');
        return;
      }

      const sessionUser = await account.get();
      if (!sessionUser?.$id) {
        setNeedsSignIn(true);
        return;
      }
      setAccountLabel(sessionUser.name || sessionUser.email || sessionUser.$id);

      const scopes = scopeParam.split(/\s+/).filter(Boolean);
      setRequest({ clientId: clientIdParam, scopes });
      setSelected(scopes);
      setShowAllScopes(false);

      const meta = { name: 'Unnamed app', tagline: 'OAuth 2.1 Application', logoUri: '' };
      try {
        const clientRes = await fetch(
          `/api/auth/oauth2/public-client?client_id=${encodeURIComponent(clientIdParam)}`,
          { credentials: 'include' }
        );
        if (clientRes.ok) {
          const data = await clientRes.json();
          const name = data?.client_name || data?.name;
          const uri = data?.client_uri || data?.uri;
          const logo = data?.logo_uri || data?.icon;
          if (name) meta.name = String(name);
          if (uri) meta.tagline = String(uri);
          if (logo) meta.logoUri = String(logo);
        }
      } catch {}
      setApp(meta);
    } catch {
      setError('Could not load this request');
    } finally {
      setLoading(false);
    }
  }, [clientIdParam, scopeParam]);

  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  // After login drawer succeeds, continue the consent flow automatically.
  useEffect(() => {
    if (!authLoading && isAuthenticated && needsSignIn) {
      void bootstrap();
    }
  }, [authLoading, isAuthenticated, needsSignIn, bootstrap]);

  const toggleScope = (scope: string) => {
    if (isLockedOidcScope(scope)) return;
    setSelected((prev) =>
      prev.includes(scope) ? prev.filter((s) => s !== scope) : [...prev, scope]
    );
  };

  const submitConsent = async (accept: boolean, scope?: string) => {
    setActing(true);
    setError(null);
    try {
      const res = await fetch('/api/auth/oauth2/consent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accept,
          ...(scope ? { scope } : {}),
          oauth_query: window.location.search,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.message || data?.error_description || 'Consent processing failed');
      }
      const redirect = data?.redirect_uri || data?.redirectUrl || data?.url;
      if (redirect) {
        window.location.assign(redirect);
        return;
      }
      throw new Error(data?.message || data?.error_description || 'Consent processing failed');
    } catch (err: any) {
      setError(err?.message || 'Could not process this request');
      setActing(false);
    }
  };

  const onApprove = async () => {
    if (!request) return;
    const locked = request.scopes.filter(isLockedOidcScope);
    const optional = selected.filter((s) => !isLockedOidcScope(s));
    const finalScopes = Array.from(new Set([...locked, ...optional]));
    await submitConsent(true, finalScopes.join(' '));
  };

  const onReject = async () => {
    if (!request) return;
    await submitConsent(false);
  };

  const appName = app?.name?.trim() || 'Unnamed app';

  const primaryScopes = useMemo(() => {
    if (!request) return [];
    const locked = request.scopes.filter(isLockedOidcScope);
    const optional = request.scopes.filter((scope) => !isLockedOidcScope(scope));
    const reads = optional.filter((scope) => scope.endsWith(':read') || scope === 'offline_access');
    const rest = optional.filter((scope) => !reads.includes(scope));
    return [...locked, ...reads, ...rest].slice(0, 6);
  }, [request]);
  const visibleScopes = showAllScopes ? request?.scopes || [] : primaryScopes;
  const hasMoreScopes = (request?.scopes.length || 0) > primaryScopes.length;

  return (
    <div className="min-h-[100dvh] bg-[#0A0908] text-white font-satoshi flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-[28px] bg-[#161412] border border-white/[0.08] p-6 space-y-5 shadow-2xl">
        <div className="space-y-1">
          <p className="text-[10px] font-extrabold uppercase tracking-[0.2em] text-white/40">
            Sign in with {getPublicProductName()}
          </p>
          <h1 className="text-2xl font-black font-clash tracking-tight text-white break-words [overflow-wrap:anywhere]">
            Allow {appName}?
          </h1>
          {app?.tagline ? (
            <p className="text-sm text-white/45 break-words [overflow-wrap:anywhere]">{app.tagline}</p>
          ) : (
            <p className="text-sm text-white/45">
              This app wants permission to use your {getPublicProductName()} account.
            </p>
          )}
        </div>

        {app?.logoUri ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={app.logoUri}
            alt=""
            className="h-14 w-14 rounded-2xl object-cover border border-white/10 bg-[#0A0908]"
          />
        ) : null}

        {loading ? (
          <div className="flex items-center gap-2 text-white/50 text-sm py-8 justify-center">
            <Loader2 className="animate-spin" size={18} />
            Loading request…
          </div>
        ) : needsSignIn ? (
          <div className="space-y-3">
            <p className="text-sm text-white/55">
              Sign in to {getPublicProductName()} to continue. You will return here to review permissions.
            </p>
            <button
              type="button"
              onClick={() => openDrawer('login')}
              className="w-full py-3 rounded-2xl bg-[#6366F1] text-white text-sm font-extrabold cursor-pointer"
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={() => void bootstrap()}
              className="w-full py-2.5 rounded-2xl border border-white/10 text-white/70 text-xs font-bold cursor-pointer"
            >
              I already signed in — continue
            </button>
          </div>
        ) : error ? (
          <div className="rounded-2xl border border-red-500/25 bg-red-500/10 px-4 py-3 text-sm text-red-200">
            {error}
          </div>
        ) : request ? (
          <>
            <div className="rounded-2xl bg-[#0A0908] border border-white/[0.06] p-3.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="h-8 w-8 rounded-xl bg-[#6366F1]/10 border border-[#6366F1]/20 grid place-items-center shrink-0">
                  <UserCheck size={15} className="text-[#6366F1]" />
                </span>
                <div className="min-w-0">
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-white/40 block">Signed in as</span>
                  <span className="text-xs font-extrabold text-white truncate block">{accountLabel}</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setNeedsSignIn(true);
                  openDrawer('login');
                }}
                className="text-xs font-bold text-[#6366F1] hover:underline cursor-pointer flex items-center gap-1 shrink-0"
              >
                <Users size={13} />
                Switch account
              </button>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-3">
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-white/40">
                  Permissions
                </p>
                <span className="text-[10px] font-bold text-white/30">
                  {request.scopes.length} requested
                </span>
              </div>
              <ul className="space-y-2">
                {visibleScopes.map((scope) => {
                  const locked = isLockedOidcScope(scope);
                  const on = selected.includes(scope);
                  return (
                    <li key={scope}>
                      <label
                        className={`flex items-start gap-3 rounded-2xl border px-3.5 py-3 cursor-pointer ${
                          on
                            ? 'border-[#6366F1]/40 bg-[#6366F1]/10'
                            : 'border-white/[0.06] bg-[#0A0908]'
                        } ${locked ? 'opacity-90' : ''}`}
                      >
                        <input
                          type="checkbox"
                          className="mt-1 accent-[#6366F1]"
                          checked={on}
                          disabled={locked || acting}
                          onChange={() => toggleScope(scope)}
                        />
                        <span className="min-w-0">
                          <span className="block text-sm font-bold text-white">
                            {scopeLabel(scope)}
                          </span>
                          <span className="block text-[11px] text-white/35 font-mono">{scope}</span>
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
              {hasMoreScopes ? (
                <button
                  type="button"
                  onClick={() => setShowAllScopes((value) => !value)}
                  aria-expanded={showAllScopes}
                  className="inline-flex items-center gap-1.5 px-1 py-1 text-xs font-bold text-[#6366F1] hover:underline cursor-pointer"
                >
                  {showAllScopes ? (
                    <>
                      Show fewer permissions
                      <ChevronUp size={14} />
                    </>
                  ) : (
                    <>
                      Show all {request.scopes.length} permissions
                      <ChevronDown size={14} />
                    </>
                  )}
                </button>
              ) : null}
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                disabled={acting}
                onClick={() => void onReject()}
                className="inline-flex items-center justify-center gap-2 py-3 rounded-2xl border border-white/10 text-white/80 text-sm font-extrabold cursor-pointer disabled:opacity-40"
              >
                <ShieldX size={16} />
                Deny
              </button>
              <button
                type="button"
                disabled={acting || selected.length === 0}
                onClick={() => void onApprove()}
                title={`Allow ${appName}`}
                className="inline-flex min-w-0 items-center justify-center gap-2 py-3 rounded-2xl bg-[#6366F1] text-white text-sm font-extrabold cursor-pointer disabled:opacity-40"
              >
                <ShieldCheck size={16} className="shrink-0" />
                <span className="min-w-0 truncate">Allow {appName}</span>
              </button>
            </div>
          </>
        ) : null}

        {!loading && !needsSignIn && !request && !error ? (
          <p className="text-sm text-white/45 text-center py-6">Nothing to review.</p>
        ) : null}
      </div>
    </div>
  );
}
