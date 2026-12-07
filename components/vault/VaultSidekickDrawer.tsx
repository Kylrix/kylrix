'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Drawer } from '@/lib/openbricks/primitives';
import {
  AlertTriangle,
  Lightbulb,
  Lock,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  WifiOff,
  X,
} from 'lucide-react';
import { NativeSidebarMount } from '@/components/layout/NativeSidebarMount';
import { useVault } from '@/context/vault-context';
import { useWorkspace } from '@/context/WorkspaceContext';
import {
  computeCredentialSuggestions,
  computeTotpSuggestions,
  type SidekickCredentialInput,
  type SidekickTotpInput,
  type VaultSuggestion,
  type VaultSuggestionSeverity,
} from '@/lib/vault/sidekick-suggestions';

export type VaultSidekickTarget = { type: string; id: string; title?: string; content?: string };

const SEVERITY_STYLES: Record<VaultSuggestionSeverity, { icon: typeof AlertTriangle; color: string; border: string }> = {
  critical: { icon: AlertTriangle, color: 'text-[#FF453A]', border: 'border-[#FF453A]/35' },
  recommended: { icon: Sparkles, color: 'text-[#F59E0B]', border: 'border-[#F59E0B]/30' },
  tip: { icon: Lightbulb, color: 'text-[#10B981]', border: 'border-[#10B981]/25' },
};

function looksLikeAccount(value?: string): boolean {
  if (!value) return false;
  if (value.length > 160) return false;
  return value.includes('@') || !/\s/.test(value);
}

function parseMeta(row: any): Record<string, any> {
  const raw = row?.metadata;
  if (!raw) return {};
  if (typeof raw === 'object') return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

function rowId(row: any): string {
  return row?.$id || row?.id || '';
}

export function VaultSidekickDrawer({
  open,
  onClose,
  target,
}: {
  open: boolean;
  onClose: () => void;
  target: VaultSidekickTarget | null;
}) {
  const { user, isVaultUnlocked } = useVault();
  const { activeWorkspace } = useWorkspace();
  const [isMobile, setIsMobile] = useState(false);
  const [loading, setLoading] = useState(false);
  const [suggestions, setSuggestions] = useState<VaultSuggestion[]>([]);
  const [unlocked, setUnlocked] = useState(false);
  const [runToken, setRunToken] = useState(0);
  const requestRef = useRef(0);
  const reviewRef = useRef<() => Promise<void>>(async () => {});

  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth < 768);
    onResize();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const review = useCallback(async () => {
    if (!target) return;
    const token = ++requestRef.current;
    setLoading(true);
    try {
      const { LocalEngine } = await import('@/lib/services/LocalEngine');
      const { looksEncrypted } = await import('@/lib/masterpass-crypto');
      const { unwrapCredentialDek, decryptCredentialField } = await import('@/lib/vault/credential-decrypt');

      const activeUserId = user?.$id || user?.id || 'guest';
      const wsId = activeWorkspace?.isPersonal ? 'personal' : activeWorkspace?.id || 'personal';
      const vaultUnlocked = isVaultUnlocked();
      const cleanLabel = (value?: string) =>
        typeof value === 'string' && value && !looksEncrypted(value) ? value : undefined;

      const readList = async (keys: string[]): Promise<any[]> => {
        for (const key of keys) {
          if (!key) continue;
          try {
            const rows = await LocalEngine.cacheGet<any[]>(key);
            if (Array.isArray(rows) && rows.length > 0) return rows;
          } catch {}
        }
        return [];
      };

      const credKeys = [
        `vault_credentials_${activeUserId}_${wsId}`,
        `vault_credentials_${activeUserId}`,
        `f_vault_creds_${activeUserId}`,
        'f_vault_creds',
        `vault_credentials_guest_${wsId}`,
      ];
      const totpKeys = [
        `vault_totp_${activeUserId}_${wsId}`,
        `vault_totp_${activeUserId}`,
        `f_vault_totp_${activeUserId}`,
        'f_vault_totp',
        `vault_totp_guest_${wsId}`,
      ];

      const [rawCreds, rawTotps] = await Promise.all([readList(credKeys), readList(totpKeys)]);

      const isTotpTarget = target.type === 'totp';

      const decryptRows = async (rows: any[]): Promise<SidekickCredentialInput[]> => {
        const limit = rows.slice(0, 100);
        const out: SidekickCredentialInput[] = [];
        for (const row of limit) {
          const meta = parseMeta(row);
          let name = row?.name || row?.title;
          let username = row?.username;
          let password = row?.password;
          let url = row?.url;
          let notes = row?.notes;

          if (vaultUnlocked) {
            try {
              const dek = row?.dek ? await unwrapCredentialDek(row.dek, activeWorkspace) : null;
              const decrypt = async (value: any): Promise<string> => {
                if (!value || typeof value !== 'string') return '';
                if (!looksEncrypted(value)) return value;
                try {
                  return await decryptCredentialField(value, dek, activeWorkspace);
                } catch {
                  return '';
                }
              };
              name = (await decrypt(name)) || row?.title || name;
              username = await decrypt(username);
              password = await decrypt(password);
              url = await decrypt(url);
              notes = await decrypt(notes);
            } catch {}
          } else {
            const clean = (value: any) =>
              typeof value === 'string' && value && !looksEncrypted(value) ? value : undefined;
            name = clean(name);
            username = clean(username);
            url = clean(url);
            notes = clean(notes);
            password = undefined;
          }

          out.push({
            id: rowId(row),
            name: typeof name === 'string' ? name : undefined,
            username: typeof username === 'string' ? username : undefined,
            password: typeof password === 'string' ? password : undefined,
            url: typeof url === 'string' ? url : undefined,
            notes: typeof notes === 'string' ? notes : undefined,
            isEnv: Boolean(row?.isEnv ?? meta.isEnv),
            isPublic: Boolean(row?.isPublic ?? meta.isPublic ?? meta.is_public),
            isGuest: Boolean(row?.isGuest ?? meta.isGuest ?? meta.is_guest),
            updatedAt: row?.$updatedAt || row?.updatedAt || row?.updated_at || row?.modifiedAt,
            createdAt: row?.$createdAt || row?.createdAt || row?.created_at,
          });
        }
        return out;
      };

      const totpInputs: SidekickTotpInput[] = rawTotps.slice(0, 100).map((row) => {
        const issuer = typeof row?.issuer === 'string' && !looksEncrypted(row.issuer) ? row.issuer : undefined;
        const accountNameRaw = row?.accountName || row?.account || row?.label;
        const accountName =
          typeof accountNameRaw === 'string' && !looksEncrypted(accountNameRaw) ? accountNameRaw : undefined;
        return {
          id: rowId(row),
          issuer: issuer || (rowId(row) === target.id ? cleanLabel(target.title) : undefined),
          accountName: accountName || (rowId(row) === target.id ? cleanLabel(target.content) : undefined),
        };
      });

      const credentialInputs = await decryptRows(rawCreds);

      let result: VaultSuggestion[] = [];

      if (isTotpTarget) {
        const existing = totpInputs.find((row) => row.id === target.id);
        const totp: SidekickTotpInput = existing || {
          id: target.id,
          issuer: cleanLabel(target.title),
          accountName: cleanLabel(target.content),
        };
        result = computeTotpSuggestions({
          totp,
          totps: totpInputs,
          credentials: credentialInputs,
          vaultUnlocked,
        });
      } else {
        const existing = credentialInputs.find((row) => row.id === target.id);
        const fallbackContent = cleanLabel(target.content);
        const credential: SidekickCredentialInput = existing || {
          id: target.id,
          name: cleanLabel(target.title),
          username: looksLikeAccount(fallbackContent) ? fallbackContent : undefined,
          notes: looksLikeAccount(fallbackContent) ? undefined : fallbackContent,
        };
        result = computeCredentialSuggestions({
          credential,
          others: credentialInputs.filter((row) => row.id !== credential.id),
          totps: totpInputs,
          vaultUnlocked,
        });
      }

      if (token !== requestRef.current) return;
      setUnlocked(vaultUnlocked);
      setSuggestions(result);
    } catch {
      if (token !== requestRef.current) return;
      setSuggestions([]);
    } finally {
      if (token === requestRef.current) setLoading(false);
    }
  }, [target, user?.$id, user?.id, activeWorkspace, isVaultUnlocked]);

  useEffect(() => {
    reviewRef.current = review;
  }, [review]);

  useEffect(() => {
    if (!open || !target) return;
    setLoading(true);
    setSuggestions([]);
    void reviewRef.current();
  }, [open, target?.id, target?.type, runToken]);

  if (!open || !target) return null;

  const typeLabel = target.type === 'totp' ? 'one-time code' : 'secret';
  const criticalCount = suggestions.filter((item) => item.severity === 'critical').length;

  const content = (
    <div className="flex h-full flex-col bg-[#161412] text-white">
      <div className="flex items-start justify-between gap-3 px-5 pt-4 pb-3 border-b border-white/10">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-black border border-[#10B981]/40 flex items-center justify-center shrink-0">
            <ShieldCheck size={20} className="text-[#10B981]" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base font-black font-clash tracking-tight">Vault Sidekick</h2>
            <p className="text-xs font-medium text-white truncate mt-0.5">
              Private review of this {typeLabel}
              {target.title ? ` · ${target.title}` : ''}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close Vault Sidekick"
          className="p-2 rounded-lg text-white hover:bg-white/10 transition-colors shrink-0"
        >
          <X size={16} />
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2 px-5 py-3 border-b border-white/10">
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black border border-[#10B981]/35 text-[#10B981] text-[11px] font-bold">
          <WifiOff size={12} />
          Works offline
        </span>
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black border border-white/20 text-white text-[11px] font-bold">
          <Lock size={12} />
          Stays on this device
        </span>
        {!unlocked && (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black border border-[#F59E0B]/40 text-[#F59E0B] text-[11px] font-bold">
            Locked
          </span>
        )}
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto px-5 py-4">
        {loading ? (
          <div className="flex flex-col items-center justify-center gap-3 py-16 text-white">
            <RefreshCw size={20} className="animate-spin text-[#10B981]" />
            <span className="text-sm font-bold">Reading your local vault…</span>
            <span className="text-xs text-white font-medium">No internet connection is used.</span>
          </div>
        ) : suggestions.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-3 py-16 text-center">
            <div className="w-12 h-12 rounded-2xl bg-black border border-[#10B981]/40 flex items-center justify-center">
              <ShieldCheck size={22} className="text-[#10B981]" />
            </div>
            <p className="text-sm font-black text-white">No intelligent recommendations right now</p>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {criticalCount > 0 && (
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#FF453A]">
                {criticalCount} thing{criticalCount === 1 ? '' : 's'} to fix now
              </p>
            )}
            {suggestions.map((item) => {
              const style = SEVERITY_STYLES[item.severity];
              const Icon = style.icon;
              return (
                <div
                  key={item.id}
                  className={`rounded-2xl bg-black border ${style.border} p-4 flex items-start gap-3`}
                >
                  <Icon size={16} className={`${style.color} shrink-0 mt-0.5`} />
                  <div className="min-w-0">
                    <p className="text-sm font-extrabold leading-snug text-white">{item.title}</p>
                    <p className="text-xs font-medium leading-relaxed text-white mt-1.5">{item.detail}</p>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="border-t border-white/10 px-5 py-3 flex items-center justify-between gap-3">
        <p className="text-[11px] font-medium text-white leading-snug">
          Suggestions are calculated here. Nothing is uploaded, ever.
        </p>
        <button
          type="button"
          onClick={() => setRunToken((n) => n + 1)}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-black border border-white/20 text-white text-xs font-bold hover:border-white/40 transition-colors disabled:opacity-50 shrink-0"
        >
          <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
          Review again
        </button>
      </div>
    </div>
  );

  if (!isMobile) {
    return (
      <NativeSidebarMount
        active={open}
        sidebarKey={`vault-sidekick-${target.type}-${target.id}`}
        width={520}
        title="Vault Sidekick"
      >
        {content}
      </NativeSidebarMount>
    );
  }

  return (
    <Drawer
      anchor="bottom"
      open={open}
      onClose={onClose}
      PaperProps={{
        sx: {
          height: '84dvh',
          maxHeight: '90dvh',
          bgcolor: '#161412',
          borderTop: '1px solid rgba(255,255,255,0.12)',
          borderTopLeftRadius: '24px',
          borderTopRightRadius: '24px',
          zIndex: 1401,
        } as any,
      }}
      ModalProps={{ keepMounted: false, disablePortal: true, sx: { zIndex: 1400 } as any }}
    >
      <div className="flex justify-center py-2">
        <div className="w-10 h-1 rounded-full bg-white/25" />
      </div>
      <div className="h-[calc(100%-24px)] overflow-hidden">{content}</div>
    </Drawer>
  );
}
