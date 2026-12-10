'use client';

import { getPublicProductName } from '@/lib/config/product-client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  getManagedConvenienceStatusAction,
  enableConvenienceModeAction,
  disableConvenienceModeAction,
} from '@/lib/actions/secure-ops';
import { ecosystemSecurity } from '@/lib/ecosystem/security';
import { useSudo } from '@/context/SudoContext';
import toast from 'react-hot-toast';

type ConvenienceStatus = {
  enabled: boolean;
  managed: boolean;
  legacy: boolean;
  needsMint: boolean;
  personalKeychain: boolean;
};

const DEFAULT_STATUS: ConvenienceStatus = {
  enabled: true,
  managed: false,
  legacy: false,
  needsMint: true,
  personalKeychain: false,
};

export function RememberUnlockSettings() {
  const [status, setStatus] = useState<ConvenienceStatus>(DEFAULT_STATUS);
  const [loading, setLoading] = useState(false);
  const { requestSudo } = useSudo();

  const syncStatus = useCallback(async () => {
    try {
      const res = await getManagedConvenienceStatusAction();
      setStatus({
        enabled: Boolean(res?.enabled),
        managed: Boolean(res?.managed),
        legacy: Boolean(res?.legacy),
        needsMint: Boolean(res?.needsMint),
        personalKeychain: Boolean((res as any)?.personalKeychain),
      });
    } catch {}
  }, []);

  useEffect(() => {
    void syncStatus();
  }, [syncStatus]);

  const exportMekBase64 = async (): Promise<string | null> => {
    const masterKey = ecosystemSecurity.getMasterKey();
    if (!masterKey) return null;
    const rawMek = await window.crypto.subtle.exportKey('raw', masterKey);
    return btoa(String.fromCharCode(...new Uint8Array(rawMek)));
  };

  const managedOnly = status.enabled && !status.personalKeychain;

  const handleToggle = async () => {
    if (status.enabled) {
      if (managedOnly) {
        toast.error('Set up your own master password or passkey before turning off managed unlock.');
        return;
      }
      const confirmed = window.confirm(
        'Turn off managed unlock?\n\nThis deletes the managed copy of your vault key. ' +
          'You will need to enter your master password for every vault operation — ' +
          `including CLI and background agents — and ${getPublicProductName()} will not be able to recover it for you.`,
      );
      if (!confirmed) return;

      setLoading(true);
      try {
        await disableConvenienceModeAction();
        await syncStatus();
        toast.success('Managed unlock disabled. Keep your master password safe.');
      } catch (err: any) {
        toast.error(err?.message || 'Failed to disable managed unlock');
      } finally {
        setLoading(false);
      }
      return;
    }

    requestSudo({
      onSuccess: async () => {
        setLoading(true);
        try {
          const rawMekBase64 = await exportMekBase64();
          if (!rawMekBase64) {
            toast.error('Unlock vault first to enable managed unlock');
            return;
          }
          await enableConvenienceModeAction({ rawUserMekBase64: rawMekBase64 });
          await syncStatus();
          toast.success('Managed unlock enabled');
        } catch (err: any) {
          toast.error(err?.message || 'Failed to enable managed unlock');
        } finally {
          setLoading(false);
        }
      },
    });
  };

  const isEnabled = status.enabled;

  return (
    <section className="rounded-[22px] bg-[#161412] border border-white/[0.06] p-5 space-y-3.5">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h3 className="text-[11px] font-extrabold uppercase tracking-wider text-white/55 font-satoshi">
              Managed unlock (Convenience Mode)
            </h3>
            {isEnabled && (
              <span className="text-[9px] font-extrabold uppercase tracking-wide text-emerald-400 bg-emerald-500/10 border border-emerald-500/25 px-1.5 py-0.5 rounded-md">
                {status.managed ? 'Active' : 'Default'}
              </span>
            )}
          </div>
          <p className="text-[10px] text-white/35 font-bold mt-1">
            On by default. {getPublicProductName()} stores a sealed copy of your vault key so CLI, background agents,
            and recovery work without password prompts.
            {managedOnly
              ? ' This is your vault’s only unlock path until you set your own master password or passkey.'
              : ''}
          </p>
        </div>
        <button
          type="button"
          disabled={loading || managedOnly}
          onClick={handleToggle}
          className={`py-1.5 px-3 rounded-lg text-[11px] font-extrabold border-none transition-colors disabled:opacity-50 ${
            isEnabled
              ? 'bg-amber-500 text-black cursor-pointer'
              : 'bg-[#0A0908] text-white/70 hover:text-white cursor-pointer'
          }`}
        >
          {loading ? '…' : isEnabled ? 'On' : 'Off'}
        </button>
      </div>

      {isEnabled ? (
        <p className="text-[10px] text-white/35 px-0.5 leading-relaxed">
          {managedOnly
            ? 'This vault runs on managed unlock until you set your own master password or passkey in the Vault section above. You cannot turn it off before then, because there would be no other way to open your data.'
            : 'Stored encrypted under your account seal. Your vault data stays end-to-end encrypted; only key recovery is delegated. Turn this off for strict zero-knowledge — you will need your master password for every operation.'}
        </p>
      ) : (
        <p className="text-[10px] text-amber-400/80 px-0.5 leading-relaxed">
          Off. There is no managed copy of your key. Every vault, CLI, and agent operation will
          require your master password. {getPublicProductName()} cannot recover it for you.
        </p>
      )}
    </section>
  );
}
