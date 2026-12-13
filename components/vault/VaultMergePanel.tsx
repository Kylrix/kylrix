'use client';

/**
 * Merge panel for vault secrets.
 *
 * Lives in the desktop right rail (opened by NativeSidebarBridge) and in a
 * mobile bottom sheet rendered by the vault page. Candidates are decrypted in
 * RAM only; the analysis never renders secret values, just field labels.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  GitMerge,
  Loader2,
  Lock,
  Sparkles,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useSudo } from '@/context/SudoContext';
import { useWorkspace } from '@/context/WorkspaceContext';
import { createCredential } from '@/lib/data';
import { analyzeVaultMerge, type VaultMergeCandidate, type VaultMergeConflict } from '@/lib/vault/merge';
import {
  VaultMergeLockedError,
  decryptVaultMergeCandidate,
  sealVaultMergeDraft,
} from '@/lib/vault/merge-operations';
import {
  cancelVaultMerge,
  toggleVaultMergeId,
  useVaultMerge,
} from '@/lib/vault/merge-store';

type SlotState =
  | { status: 'loading' }
  | { status: 'ready'; candidate: VaultMergeCandidate }
  | { status: 'error'; message: string; locked: boolean };

function timeOf(candidate: VaultMergeCandidate): number {
  const parsed = Date.parse(candidate.updatedAt || '');
  return Number.isFinite(parsed) ? parsed : 0;
}

function conflictCaption(conflict: VaultMergeConflict): string {
  if (conflict.kind === 'customField') return 'Custom field';
  if (conflict.kind === 'type') return 'Secret type';
  return 'Field';
}

export function VaultMergePanel() {
  const merge = useVaultMerge();
  const { activeWorkspace, attachEntityToActiveWorkspace } = useWorkspace();
  const { requestSudo } = useSudo();

  const [slots, setSlots] = useState<Record<string, SlotState>>({});
  const [unlockNonce, setUnlockNonce] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedRows = useMemo(
    () => merge.selectedIds.map((id) => merge.rows[id]).filter(Boolean),
    [merge.selectedIds, merge.rows],
  );
  const rowsSignature = selectedRows
    .map((row) => `${row.$id || row.id}:${row.updatedAt || row.$updatedAt || ''}:${row.dek ? 1 : 0}`)
    .join('|');
  const workspaceKey = `${activeWorkspace?.id || 'personal'}:${activeWorkspace?.isPersonal ? 1 : 0}`;

  useEffect(() => {
    if (!merge.active) {
      setSlots({});
      return;
    }
    let cancelled = false;
    setSlots(
      Object.fromEntries(
        selectedRows.map((row) => [String(row.$id || row.id), { status: 'loading' } as SlotState]),
      ),
    );

    void (async () => {
      const entries = await Promise.all(
        selectedRows.map(async (row) => {
          const id = String(row.$id || row.id);
          try {
            const candidate = await decryptVaultMergeCandidate(row, activeWorkspace);
            return [id, { status: 'ready', candidate } as SlotState] as const;
          } catch (err: any) {
            return [
              id,
              {
                status: 'error',
                message: err?.message || 'Could not read this secret.',
                locked: err instanceof VaultMergeLockedError,
              } as SlotState,
            ] as const;
          }
        }),
      );
      if (!cancelled) setSlots(Object.fromEntries(entries));
    })();

    return () => {
      cancelled = true;
    };
    // Decrypt depends on the workspace key only; the workspace object identity
    // churns between provider renders.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [merge.active, rowsSignature, workspaceKey, unlockNonce]);

  const slotList = merge.selectedIds.map((id) => slots[id]).filter(Boolean) as SlotState[];
  const readyCandidates = slotList
    .filter((slot): slot is Extract<SlotState, { status: 'ready' }> => slot.status === 'ready')
    .map((slot) => slot.candidate);
  const lockedSlot = slotList.find(
    (slot): slot is Extract<SlotState, { status: 'error' }> => slot.status === 'error' && slot.locked,
  );
  const failedSlot = slotList.find(
    (slot): slot is Extract<SlotState, { status: 'error' }> => slot.status === 'error',
  );
  const stillLoading = slotList.some((slot) => slot.status === 'loading');
  const canAnalyze = !stillLoading && readyCandidates.length === merge.selectedIds.length && readyCandidates.length > 0;
  const analysis = canAnalyze ? analyzeVaultMerge(readyCandidates) : null;

  const newestId = useMemo(() => {
    if (readyCandidates.length === 0) return null;
    return readyCandidates.reduce((best, candidate) =>
      timeOf(candidate) > timeOf(best) ? candidate : best,
    ).id;
  }, [readyCandidates]);

  const conflicts = analysis?.conflicts || [];
  const enoughSecrets = merge.selectedIds.length >= 2;
  const canComplete = enoughSecrets && Boolean(analysis) && !stillLoading && !failedSlot && analysis!.mergeable && !busy;

  const handleUnlock = useCallback(() => {
    requestSudo({
      onSuccess: () => {
        setError(null);
        setUnlockNonce((value) => value + 1);
      },
    });
  }, [requestSudo]);

  const runMerge = useCallback(
    async (force: boolean) => {
      if (!analysis || busy) return;
      if (!force && !analysis.mergeable) return;
      setBusy(true);
      setError(null);
      try {
        const sealed = await sealVaultMergeDraft(analysis.draft);
        const created = await createCredential(sealed as any);
        const createdId = created?.$id || created?.id;

        if (createdId && activeWorkspace && !activeWorkspace.isPersonal) {
          try {
            await attachEntityToActiveWorkspace('credential', createdId);
          } catch {}
        }

        toast.success(
          force
            ? `Force-merged into “${analysis.draft.name}” — newest values won each conflict.`
            : `Merged into “${analysis.draft.name}”.`,
        );
        window.dispatchEvent(
          new CustomEvent('kylrix:vault-merge-complete', {
            detail: {
              credential: created,
              mergedFromIds: analysis.draft.mergedFromIds,
              forced: force,
            },
          }),
        );
        cancelVaultMerge();
      } catch (err: any) {
        const message =
          err?.message ||
          (err instanceof VaultMergeLockedError
            ? 'Unlock the vault to finish this merge.'
            : 'Merge failed.');
        setError(message);
        toast.error(message);
        if (err instanceof VaultMergeLockedError) {
          requestSudo({ onSuccess: () => setUnlockNonce((value) => value + 1) });
        }
      } finally {
        setBusy(false);
      }
    },
    [analysis, busy, activeWorkspace, attachEntityToActiveWorkspace, requestSudo],
  );

  if (!merge.active) return null;

  return (
    <div className="w-full h-full min-h-0 bg-[#161412] text-white p-3.5 sm:p-4 flex flex-col gap-3 overflow-y-auto font-satoshi">
      {/* Header */}
      <div className="flex flex-col gap-1 shrink-0 border-b border-white/5 pb-2.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-[#6366F1] animate-pulse" />
            <p className="text-[10px] font-black uppercase tracking-[0.16em] text-[#6366F1]">
              Merge mode
            </p>
          </div>
          <button
            type="button"
            onClick={cancelVaultMerge}
            disabled={busy}
            className="text-xs font-bold text-[#9B9691] hover:text-white px-2 py-0.5 rounded-lg hover:bg-white/5 cursor-pointer flex items-center gap-1 disabled:opacity-50"
          >
            <X size={14} />
            Cancel
          </button>
        </div>
        <h4 className="text-sm font-extrabold text-white font-clash leading-tight flex items-center gap-2">
          <GitMerge size={16} className="text-[#6366F1]" />
          {merge.selectedIds.length} secret{merge.selectedIds.length === 1 ? '' : 's'} in merge
        </h4>
      </div>

      {/* Candidates */}
      <div className="flex flex-col gap-1.5">
        {merge.selectedIds.map((id, index) => {
          const slot = slots[id];
          const row = merge.rows[id];
          const candidate = slot?.status === 'ready' ? slot.candidate : null;
          const displayName =
            candidate?.name || (row ? 'Reading secret…' : 'Preparing secret…');
          const isNewest = Boolean(candidate && candidate.id === newestId);
          const isConflict = Boolean(candidate && analysis?.conflictingIds.includes(candidate.id));
          const secondary = candidate
            ? candidate.isEnv
              ? `${candidate.customFields.length} variable${candidate.customFields.length === 1 ? '' : 's'}`
              : candidate.username || (candidate.customFields.length > 0
                  ? `${candidate.customFields.length} custom field${candidate.customFields.length === 1 ? '' : 's'}`
                  : candidate.url || 'No extra fields')
            : slot?.status === 'error'
              ? slot.message
              : 'Decrypting…';

          return (
            <div
              key={id}
              className={`flex items-center gap-2.5 px-3 py-2.5 rounded-xl border bg-[#0A0908] ${
                isConflict ? 'border-[#F59E0B]/40' : 'border-[#1C1A18]'
              }`}
            >
              <div className="w-6 h-6 rounded-md bg-[#161412] border border-white/10 flex items-center justify-center text-[10px] font-black text-white/60 shrink-0">
                {index + 1}
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="text-xs font-bold text-white truncate">{displayName}</span>
                  {isNewest && (
                    <span className="shrink-0 px-1.5 py-0.5 rounded-md bg-[#10B981]/10 border border-[#10B981]/30 text-[9px] font-black uppercase tracking-wider text-[#10B981]">
                      Newest
                    </span>
                  )}
                  {isConflict && (
                    <span className="shrink-0 px-1.5 py-0.5 rounded-md bg-[#F59E0B]/10 border border-[#F59E0B]/30 text-[9px] font-black uppercase tracking-wider text-[#F59E0B]">
                      Conflict
                    </span>
                  )}
                  {slot?.status === 'loading' && (
                    <Loader2 size={11} className="animate-spin text-white/40 shrink-0" />
                  )}
                  {slot?.status === 'ready' && !isConflict && (
                    <Check size={11} className="text-[#10B981] shrink-0" />
                  )}
                  {slot?.status === 'error' && (
                    <AlertTriangle size={11} className="text-[#FF453A] shrink-0" />
                  )}
                </div>
                <p className="text-[10px] text-white/45 truncate">{secondary}</p>
              </div>
              <button
                type="button"
                onClick={() => toggleVaultMergeId(id)}
                disabled={busy}
                className="p-1 rounded-md text-white/40 hover:text-white hover:bg-white/5 cursor-pointer shrink-0 disabled:opacity-40"
                title="Remove from merge"
                aria-label="Remove from merge"
              >
                <X size={13} />
              </button>
            </div>
          );
        })}
      </div>

      {merge.selectedIds.length < 2 && (
        <div className="px-3 py-2.5 rounded-xl border border-dashed border-white/15 bg-[#0A0908] text-[11px] text-white/50 leading-relaxed">
          Select one or more secrets from the grid to merge into this one.
        </div>
      )}

      {/* Locked / unreadable candidates */}
      {lockedSlot && (
        <div className="px-3 py-3 rounded-xl border border-[#F59E0B]/30 bg-[#F59E0B]/5">
          <div className="flex items-center gap-2 mb-1">
            <Lock size={13} className="text-[#F59E0B]" />
            <p className="text-[11px] font-black text-[#F59E0B]">Vault locked</p>
          </div>
          <p className="text-[11px] text-white/55 leading-relaxed mb-2">
            Some selected secrets can only be merged after unlocking the vault.
          </p>
          <button
            type="button"
            onClick={handleUnlock}
            className="w-full px-3 py-2 rounded-lg bg-[#F59E0B] hover:bg-[#F59E0B]/90 text-black text-[11px] font-black transition-colors cursor-pointer"
          >
            Unlock vault
          </button>
        </div>
      )}

      {failedSlot && !lockedSlot && (
        <div className="px-3 py-3 rounded-xl border border-[#FF453A]/30 bg-[#FF453A]/5">
          <div className="flex items-center gap-2 mb-1">
            <AlertTriangle size={13} className="text-[#FF453A]" />
            <p className="text-[11px] font-black text-[#FF453A]">Some secrets can&apos;t be read</p>
          </div>
          <p className="text-[11px] text-white/55 leading-relaxed">
            Remove the failing secrets to continue. {failedSlot.message}
          </p>
        </div>
      )}

      {/* Analysis summary */}
      {analysis && (
        <div className="rounded-xl border border-[#1C1A18] bg-[#0A0908] px-3 py-2.5">
          <div className="flex items-center gap-2 mb-1.5">
            {analysis.mergeable ? (
              <Sparkles size={13} className="text-[#10B981]" />
            ) : (
              <AlertTriangle size={13} className="text-[#F59E0B]" />
            )}
            <p className={`text-[11px] font-black ${analysis.mergeable ? 'text-[#10B981]' : 'text-[#F59E0B]'}`}>
              {analysis.mergeable
                ? 'Ready to merge cleanly'
                : `${conflicts.length} conflict${conflicts.length === 1 ? '' : 's'} found`}
            </p>
          </div>
          <p className="text-[10px] text-white/45">
            {analysis.stats.secrets} secrets · {analysis.stats.fields} fields · {analysis.stats.notes} note{analysis.stats.notes === 1 ? '' : 's'} · {analysis.stats.customFields} custom field{analysis.stats.customFields === 1 ? '' : 's'}
          </p>
        </div>
      )}

      {/* Conflicts */}
      {conflicts.length > 0 && (
        <div className="rounded-xl border border-[#F59E0B]/30 bg-[#F59E0B]/5 px-3 py-2.5 flex flex-col gap-2">
          <p className="text-[10px] font-black uppercase tracking-wider text-[#F59E0B]">
            Conflicting values
          </p>
          <div className="flex flex-col gap-1.5">
            {conflicts.map((conflict) => (
              <div key={conflict.key} className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[11px] font-bold text-white truncate">{conflict.label}</p>
                  <p className="text-[10px] text-white/45">
                    {conflictCaption(conflict)}
                  </p>
                </div>
                <p className="text-[10px] text-white/55 text-right shrink-0 max-w-[45%] truncate">
                  Keeps <span className="text-white/80 font-bold">{conflict.winnerName}</span>
                </p>
              </div>
            ))}
          </div>
          <p className="text-[10px] text-[#F59E0B]/90 leading-relaxed">
            Force merge keeps the most recently updated secret&apos;s value for every conflict.
          </p>
        </div>
      )}

      {error && (
        <p className="text-[11px] text-[#FF453A] leading-relaxed">{error}</p>
      )}

      {/* Actions */}
      <div className="mt-auto flex flex-col gap-2 pt-1">
        <button
          type="button"
          onClick={() => void runMerge(false)}
          disabled={!canComplete}
          className={`w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl text-xs font-black border transition-all cursor-pointer ${
            canComplete
              ? 'bg-[#6366F1] hover:bg-[#5254E8] text-white border-[#6366F1] shadow-[0_0_12px_rgba(99,102,241,0.3)]'
              : 'bg-[#161412] border-[#1C1A18] text-white/40 cursor-not-allowed'
          }`}
        >
          {busy ? <Loader2 size={14} className="animate-spin" /> : <GitMerge size={14} />}
          Complete merge
        </button>

        {conflicts.length > 0 && (
          <button
            type="button"
            onClick={() => void runMerge(true)}
            disabled={busy || !enoughSecrets || stillLoading || Boolean(failedSlot) || !analysis}
            className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl text-xs font-black bg-[#F59E0B]/10 hover:bg-[#F59E0B]/20 text-[#F59E0B] border border-[#F59E0B]/40 transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <AlertTriangle size={14} />
            Force merge — newest wins
          </button>
        )}

        <p className="text-[10px] text-white/35 text-center leading-relaxed">
          Creates a new secret. The originals stay untouched.
        </p>
      </div>
    </div>
  );
}

export default VaultMergePanel;
