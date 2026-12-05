'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Copy, KeyRound, RefreshCw, ShieldCheck, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import {
  finalizeSealRotationAction,
  getSealKeyStatusAction,
  importSealRootKeyAction,
  revokeManagedKeyForUserAction,
  rotateSealKeyAction,
} from '@/lib/actions/admin/seal-keys';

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

  const handleRotate = async () => {
    const confirmed = window.confirm(
      'Generate a new root key?\n\nVault data is not re-encrypted. You must copy the new value into KYLRIX_MEK and redeploy. The old env key keeps working until you finalize.',
    );
    if (!confirmed) return;
    setRotating(true);
    try {
      const res = await rotateSealKeyAction('ROTATE');
      setNewEnvKey(res.newEnvKey);
      toast.success(`Root version ${res.version} prepared. Update KYLRIX_MEK, then finalize.`);
      await load();
    } catch (err: any) {
      toast.error(err?.message || 'Rotation failed');
    } finally {
      setRotating(false);
    }
  };

  const handleImportRoot = async () => {
    const trimmed = rootKeyInput.trim();
    if (!trimmed) {
      toast.error('Paste a root key first');
      return;
    }
    const confirmed = window.confirm(
      'Store this as the active root key?\n\nEvery existing user seal key is re-sealed under it, managed vault wrappers keep working, and vault data is never re-encrypted. The key is sealed under KYLRIX_MEK and never displayed again.',
    );
    if (!confirmed) return;
    setImporting(true);
    try {
      const res = await importSealRootKeyAction(trimmed, 'STORE ROOT KEY');
      setRootKeyInput('');
      toast.success(
        `Root v${res.version} stored (${res.fingerprint})${
          res.resealedUsers ? ` · re-sealed ${res.resealedUsers} user key(s)` : ''
        }`,
      );
      await load();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to store root key');
    } finally {
      setImporting(false);
    }
  };

  const handleFinalize = async () => {
    const confirmed = window.confirm(
      'Finalize rotation?\n\nOnly do this after KYLRIX_MEK has been updated and the app redeployed. Superseded roots will be deleted permanently.',
    );
    if (!confirmed) return;
    try {
      const res = await finalizeSealRotationAction('FINALIZE');
      setNewEnvKey(null);
      toast.success(`Finalized. Removed ${res.removed} superseded root(s).`);
      await load();
    } catch (err: any) {
      toast.error(err?.message || 'Finalize failed');
    }
  };

  const handleRevoke = async (userId: string) => {
    const confirmed = window.confirm(
      `Revoke managed unlock for ${userId}? Their convenience mode will be turned off and their next operations will require the master password.`,
    );
    if (!confirmed) return;
    try {
      await revokeManagedKeyForUserAction(userId);
      toast.success('Managed key revoked');
      await load();
    } catch (err: any) {
      toast.error(err?.message || 'Revoke failed');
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

  return (
    <div className="space-y-5 max-w-4xl">
      <div>
        <h2 className="text-xl font-black font-clash text-white tracking-tight flex items-center gap-2">
          <KeyRound size={18} /> Seal Keys
        </h2>
        <p className="text-[11px] text-white/40 font-bold mt-1">
          Root keys that protect managed (convenience) vault wrappers. Env rotation never
          re-encrypts vault data or user seal keys; importing a new root re-seals seal keys only.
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

      <div className="rounded-[20px] bg-[#161412] border border-white/[0.06] p-5 space-y-3">
        <div>
          <h3 className="text-[11px] font-extrabold uppercase tracking-wider text-white/55">
            Root key escrow
          </h3>
          <p className="text-[10px] text-white/35 font-bold mt-1">
            Paste the 32-byte root key (64 hex chars or base64). It is sealed under the running
            KYLRIX_MEK with per-version AAD, stored in <span className="font-mono">seal_roots</span>,
            and never displayed again. Storing a new root re-seals every user seal key so managed
            wrappers keep opening; vault data is never re-encrypted.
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
            className="flex-1 min-w-0 rounded-lg bg-[#0A0908] border border-white/10 px-2.5 py-2 text-[11px] font-mono text-white/80"
          />
          <button
            type="button"
            onClick={handleImportRoot}
            disabled={importing || !rootKeyInput.trim()}
            className="py-2 px-3 rounded-lg text-[11px] font-extrabold bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 cursor-pointer disabled:opacity-50 flex items-center justify-center gap-1.5"
          >
            <ShieldCheck size={12} />
            {importing ? 'Storing…' : 'Store root key'}
          </button>
        </div>
      </div>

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
            onClick={handleRotate}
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
              onClick={handleFinalize}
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
                  onClick={() => handleRevoke(row.userId)}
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
