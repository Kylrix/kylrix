'use client';

import { getPublicProductName } from '@/lib/config/product-client';

import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Copy, KeyRound, RefreshCw, ShieldCheck, Trash2, X } from 'lucide-react';
import toast from 'react-hot-toast';
import {
  finalizeSealRotationAction,
  getSealKeyStatusAction,
  importSealRootKeyAction,
  revokeManagedKeyForUserAction,
  rotateSealKeyAction,
} from '@/lib/actions/admin/seal-keys';

type ConfirmAction =
  | { kind: 'import' }
  | { kind: 'rotate' }
  | { kind: 'finalize' }
  | { kind: 'revoke'; userId: string };

type ManagedUser = {
  userId: string;
  createdAt: string;
  rotatedAt: string | null;
  lastUsedAt: string | null;
};

type SealStatus = {
  version: number | null;
  status: string | null;
  envFingerprint: string | null;
  activeFingerprint: string | null;
  envMatchesActive: boolean;
  origin: string | null;
  rotatedAt: string | null;
  supersededRoots: number;
  managedUsers: number;
  sealKeyUsers: number;
  recentManagedUsers: ManagedUser[];
};

const EMPTY_STATUS: SealStatus = {
  version: null,
  status: null,
  envFingerprint: null,
  activeFingerprint: null,
  envMatchesActive: false,
  origin: null,
  rotatedAt: null,
  supersededRoots: 0,
  managedUsers: 0,
  sealKeyUsers: 0,
  recentManagedUsers: [],
};

export default function SealKeyManager() {
  const [status, setStatus] = useState<SealStatus>(EMPTY_STATUS);
  const [loading, setLoading] = useState(true);
  const [rotating, setRotating] = useState(false);
  const [newEnvKey, setNewEnvKey] = useState<string | null>(null);
  const [rootKeyInput, setRootKeyInput] = useState('');
  const [importing, setImporting] = useState(false);
  const [confirmAction, setConfirmAction] = useState<ConfirmAction | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await getSealKeyStatusAction();
      setStatus({ ...EMPTY_STATUS, ...res });
    } catch (err: any) {
      toast.error(err?.message || 'Failed to load seal key status');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const requestImportRoot = () => {
    if (!rootKeyInput.trim()) {
      toast.error('Paste a root key first');
      return;
    }
    setConfirmAction({ kind: 'import' });
  };

  const executeConfirmedAction = async () => {
    const action = confirmAction;
    if (!action || confirmBusy) return;
    setConfirmBusy(true);
    try {
      if (action.kind === 'import') {
        const trimmed = rootKeyInput.trim();
        if (!trimmed) {
          toast.error('Paste a root key first');
          setConfirmAction(null);
          return;
        }
        setImporting(true);
        const res = await importSealRootKeyAction(trimmed, 'STORE ROOT KEY');
        setRootKeyInput('');
        toast.success(
          `Root v${res.version} stored (${res.fingerprint})${
            res.resealedUsers ? ` · re-sealed ${res.resealedUsers} user key(s)` : ''
          }`,
        );
      } else if (action.kind === 'rotate') {
        setRotating(true);
        const res = await rotateSealKeyAction('ROTATE');
        setNewEnvKey(res.newEnvKey);
        toast.success(`Root version ${res.version} prepared. Update KYLRIX_MEK, then finalize.`);
      } else if (action.kind === 'finalize') {
        const res = await finalizeSealRotationAction('FINALIZE');
        setNewEnvKey(null);
        toast.success(`Finalized. Removed ${res.removed} superseded root(s).`);
      } else {
        await revokeManagedKeyForUserAction(action.userId);
        toast.success('Managed key revoked');
      }
      setConfirmAction(null);
      await load();
    } catch (err: any) {
      const fallback =
        action.kind === 'import'
          ? 'Failed to store root key'
          : action.kind === 'rotate'
            ? 'Rotation failed'
            : action.kind === 'finalize'
              ? 'Finalize failed'
              : 'Revoke failed';
      toast.error(err?.message || fallback);
    } finally {
      setImporting(false);
      setRotating(false);
      setConfirmBusy(false);
    }
  };

  const copyEnvKey = async () => {
    if (!newEnvKey) return;
    try {
      await navigator.clipboard.writeText(newEnvKey);
      toast.success('New KYLRIX_MEK copied');
    } catch {
      toast.error('Copy failed — select the value manually');
    }
  };

  const confirmMeta =
    confirmAction?.kind === 'import'
      ? {
          title: 'Store root key',
          body: 'This becomes the active root for this installation. It is sealed under the running KYLRIX_MEK and never displayed again.',
          note:
            status.sealKeyUsers > 0
              ? `${status.sealKeyUsers} existing user seal key(s) will be re-sealed. Vault data is not re-encrypted.`
              : 'Vault data is not re-encrypted. This is a one-time setup.',
          confirmLabel: 'Store root key',
          confirmClass: 'bg-emerald-500 text-black hover:bg-emerald-400',
          iconClass: 'text-emerald-300 border-emerald-500/30 bg-emerald-500/10',
          icon: <ShieldCheck size={16} />,
        }
      : confirmAction?.kind === 'rotate'
        ? {
            title: 'Generate a new root key',
            body: 'Rotation prepares a fresh environment key. Copy the one-time value into KYLRIX_MEK and redeploy; the old key keeps working until you finalize.',
            note: 'Vault data and user seal keys are not re-encrypted.',
            confirmLabel: 'Generate & rotate',
            confirmClass: 'bg-[#6366F1] text-white hover:bg-[#5254E8]',
            iconClass: 'text-indigo-300 border-indigo-500/30 bg-indigo-500/10',
            icon: <RefreshCw size={16} />,
          }
        : confirmAction?.kind === 'finalize'
          ? {
              title: 'Finalize rotation',
              body: 'Only continue after KYLRIX_MEK has been updated and the app redeployed. Superseded roots are deleted permanently.',
              note: 'This cannot be undone.',
              confirmLabel: 'Finalize',
              confirmClass: 'bg-emerald-500 text-black hover:bg-emerald-400',
              iconClass: 'text-amber-300 border-amber-500/30 bg-amber-500/10',
              icon: <AlertTriangle size={16} />,
            }
          : confirmAction?.kind === 'revoke'
            ? {
                title: 'Revoke managed unlock',
                body: `User ${confirmAction.userId} loses zero-prompt vault access and must unlock with their master password or passkey from now on.`,
                note: 'Their saved provider keys are kept.',
                confirmLabel: 'Revoke',
                confirmClass: 'bg-rose-500 text-white hover:bg-rose-400',
                iconClass: 'text-rose-300 border-rose-500/30 bg-rose-500/10',
                icon: <Trash2 size={16} />,
              }
            : null;

  return (
    <div className="space-y-5 max-w-4xl">
      <div>
        <h2 className="text-xl font-black font-clash text-white tracking-tight flex items-center gap-2">
          <KeyRound size={18} /> Seal Keys
        </h2>
        <p className="text-[11px] text-white/40 font-bold mt-1">
          Root keys that protect managed (convenience) vault wrappers. Storing the root is a
          one-time setup per installation; env rotation never re-encrypts vault data or user seal keys.
        </p>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Stat label="Active version" value={loading ? '…' : status.version ? `v${status.version}` : '—'} />
        <Stat label="Managed users" value={loading ? '…' : String(status.managedUsers)} />
        <Stat label="User seal keys" value={loading ? '…' : String(status.sealKeyUsers)} />
        <Stat
          label="Env status"
          value={status.envMatchesActive ? 'Matched' : 'Pending'}
          tone={status.envMatchesActive ? 'ok' : 'warn'}
        />
        <Stat label="Root origin" value={status.origin === 'operator' ? 'Operator' : status.origin ? 'Generated' : '—'} />
        <Stat label="Superseded roots" value={String(status.supersededRoots)} />
      </div>

      {status.version !== null ? (
        <div className="rounded-[20px] bg-[#161412] border border-white/[0.06] p-5 space-y-1.5">
          <h3 className="text-[11px] font-extrabold uppercase tracking-wider text-white/55">
            Root key escrow
          </h3>
          <p className="text-[10px] text-white/35 font-bold">
            Root v{status.version} is registered ({status.origin === 'operator' ? 'operator supplied' : `generated by ${getPublicProductName()}`})
            and sealed under the running KYLRIX_MEK. A root key is stored once per installation — to change the
            environment key, use rotation below.
          </p>
        </div>
      ) : loading ? (
        <div className="rounded-[20px] bg-[#161412] border border-white/[0.06] p-5 space-y-1.5">
          <h3 className="text-[11px] font-extrabold uppercase tracking-wider text-white/55">
            Root key escrow
          </h3>
          <p className="text-[10px] text-white/35 font-bold">Checking root status…</p>
        </div>
      ) : (
        <div className="rounded-[20px] bg-[#161412] border border-white/[0.06] p-5 space-y-3">
          <div>
            <h3 className="text-[11px] font-extrabold uppercase tracking-wider text-white/55">
              Root key escrow
            </h3>
            <p className="text-[10px] text-white/35 font-bold mt-1">
              Paste the 32-byte root key (64 hex chars or base64). It is sealed under the running
              KYLRIX_MEK with per-version AAD, stored in <span className="font-mono">seal_roots</span>,
              and never displayed again. This is a one-time setup per installation.
            </p>
            {status.sealKeyUsers > 0 && (
              <p className="text-[10px] font-bold text-amber-300/80 mt-1.5">
                This will re-seal {status.sealKeyUsers} existing user seal key(s). The previous root
                stays readable until finalized.
              </p>
            )}
          </div>
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <input
              type="password"
              autoComplete="off"
              spellCheck={false}
              value={rootKeyInput}
              onChange={(event) => setRootKeyInput(event.target.value)}
              placeholder="64 hex characters or 32-byte base64"
              disabled={loading}
              className="flex-1 min-w-0 rounded-lg bg-[#0A0908] border border-white/10 px-2.5 py-2 text-[11px] font-mono text-white/80 disabled:opacity-50"
            />
            <button
              type="button"
              onClick={requestImportRoot}
              disabled={loading || importing || !rootKeyInput.trim()}
              className="py-2 px-3 rounded-lg text-[11px] font-extrabold bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 cursor-pointer disabled:opacity-50 flex items-center justify-center gap-1.5"
            >
              <ShieldCheck size={12} />
              {importing ? 'Storing…' : 'Store root key'}
            </button>
          </div>
        </div>
      )}

      <div className="rounded-[20px] bg-[#161412] border border-white/[0.06] p-5 space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h3 className="text-[11px] font-extrabold uppercase tracking-wider text-white/55">
              Env root rotation
            </h3>
            <p className="text-[10px] text-white/35 font-bold mt-1">
              Running env fingerprint: <span className="font-mono">{status.envFingerprint || '—'}</span>
              {' · '}active root fingerprint: <span className="font-mono">{status.activeFingerprint || '—'}</span>
              {!status.envMatchesActive && (
                <> · <span className="text-amber-300/80">pending redeploy</span></>
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setConfirmAction({ kind: 'rotate' })}
            disabled={rotating}
            className="py-1.5 px-3 rounded-lg text-[11px] font-extrabold bg-[#6366F1] text-white cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
          >
            <RefreshCw size={12} className={rotating ? 'animate-spin' : ''} />
            {rotating ? 'Rotating…' : 'Generate & rotate'}
          </button>
        </div>

        {newEnvKey && (
          <div className="space-y-2 rounded-[14px] bg-amber-500/[0.06] border border-amber-500/20 p-3">
            <p className="text-[10px] font-bold text-amber-300/90">
              Copy this into KYLRIX_MEK and redeploy. It is shown once and replaces the previous env key.
            </p>
            <div className="flex items-center gap-2">
              <input
                readOnly
                value={newEnvKey}
                className="flex-1 min-w-0 rounded-lg bg-[#0A0908] border border-white/10 px-2.5 py-2 text-[11px] font-mono text-white/80"
              />
              <button
                type="button"
                onClick={copyEnvKey}
                className="p-2 rounded-lg bg-white/10 hover:bg-white/15 text-white cursor-pointer"
                title="Copy"
              >
                <Copy size={13} />
              </button>
            </div>
            <button
              type="button"
              onClick={() => setConfirmAction({ kind: 'finalize' })}
              className="py-1.5 px-3 rounded-lg text-[11px] font-extrabold bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 cursor-pointer flex items-center gap-1.5"
            >
              <ShieldCheck size={12} /> Finalize after redeploy
            </button>
          </div>
        )}
      </div>

      <div className="rounded-[20px] bg-[#161412] border border-white/[0.06] p-4">
        <h3 className="text-[11px] font-extrabold uppercase tracking-wider text-white/55 mb-2">
          Recent managed wrappers
        </h3>
        {status.recentManagedUsers.length === 0 ? (
          <p className="text-[11px] text-white/30 font-bold">No managed keys yet.</p>
        ) : (
          <div className="space-y-1.5">
            {status.recentManagedUsers.map((row) => (
              <div
                key={row.userId}
                className="flex items-center justify-between gap-2 rounded-xl bg-[#0A0908] border border-white/[0.04] px-3 py-2"
              >
                <div className="min-w-0">
                  <p className="text-[11px] font-mono text-white/70 truncate">{row.userId}</p>
                  <p className="text-[9px] font-bold text-white/30">
                    created {row.createdAt ? new Date(row.createdAt).toLocaleDateString() : '—'}
                    {row.lastUsedAt ? ` · last used ${new Date(row.lastUsedAt).toLocaleDateString()}` : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setConfirmAction({ kind: 'revoke', userId: row.userId })}
                  className="p-1.5 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-400 cursor-pointer"
                  title="Revoke managed key"
                >
                  <Trash2 size={12} />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {confirmAction && confirmMeta && (
        <div
          className="fixed inset-0 z-[10000] flex items-end md:items-stretch md:justify-end bg-black/75 animate-in fade-in duration-150"
          onClick={() => {
            if (!confirmBusy) setConfirmAction(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={confirmMeta.title}
            className="w-full md:w-[440px] bg-[#161412] border-t-2 md:border-t-0 md:border-l-2 border-white/20 rounded-t-[24px] md:rounded-none max-h-[88dvh] md:max-h-none md:h-dvh flex flex-col overflow-hidden shadow-2xl animate-slide-up"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${confirmMeta.iconClass}`}>
                  {confirmMeta.icon}
                </span>
                <h3 className="font-black font-clash text-base text-white truncate">
                  {confirmMeta.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => !confirmBusy && setConfirmAction(null)}
                disabled={confirmBusy}
                className="p-2 rounded-xl hover:bg-white/10 text-white/60 hover:text-white transition-all cursor-pointer disabled:opacity-40"
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-3">
              <p className="text-[12px] font-semibold text-white/75 leading-relaxed">
                {confirmMeta.body}
              </p>
              <p className="text-[11px] font-bold text-white/45 leading-relaxed">
                {confirmMeta.note}
              </p>
            </div>

            <div className="p-4 pb-6 md:pb-4 border-t border-white/10 flex items-stretch gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setConfirmAction(null)}
                disabled={confirmBusy}
                className="flex-1 py-2.5 rounded-xl text-[11px] font-extrabold bg-white/[0.06] border border-white/10 text-white hover:bg-white/10 cursor-pointer disabled:opacity-40"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={executeConfirmedAction}
                disabled={confirmBusy}
                className={`flex-1 py-2.5 rounded-xl text-[11px] font-extrabold cursor-pointer disabled:opacity-50 flex items-center justify-center gap-1.5 ${confirmMeta.confirmClass}`}
              >
                {confirmBusy ? (
                  <RefreshCw size={12} className="animate-spin" />
                ) : (
                  confirmMeta.icon
                )}
                {confirmBusy ? 'Working…' : confirmMeta.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: 'ok' | 'warn' }) {
  return (
    <div className="rounded-[16px] bg-[#161412] border border-white/[0.06] p-3">
      <p className="text-[9px] font-extrabold uppercase tracking-wider text-white/35">{label}</p>
      <p
        className={`text-sm font-black mt-1 ${
          tone === 'ok' ? 'text-emerald-400' : tone === 'warn' ? 'text-amber-400' : 'text-white'
        }`}
      >
        {value}
      </p>
    </div>
  );
}
