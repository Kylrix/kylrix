'use client';

import { useSyncExternalStore } from 'react';

/**
 * Shared external store for vault merge mode.
 *
 * The vault grid (credential cards), the desktop right rail panel, and the
 * mobile sheet all read the same state. Raw rows are held in memory only —
 * they are the same ciphertext rows already in the vault list; decryption
 * happens inside the merge panel.
 */

export interface VaultMergeSnapshot {
  active: boolean;
  seedId: string | null;
  selectedIds: string[];
  rows: Record<string, any>;
}

type VaultMergeState = VaultMergeSnapshot;

const EMPTY_SNAPSHOT: VaultMergeSnapshot = Object.freeze({
  active: false,
  seedId: null,
  selectedIds: [],
  rows: {},
});

let state: VaultMergeState = { active: false, seedId: null, selectedIds: [], rows: {} };
let snapshot: VaultMergeSnapshot = { ...EMPTY_SNAPSHOT };
const listeners = new Set<() => void>();

function emit() {
  snapshot = {
    active: state.active,
    seedId: state.seedId,
    selectedIds: state.selectedIds,
    rows: state.rows,
  };
  for (const listener of listeners) listener();
}

export function subscribeVaultMerge(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getVaultMergeSnapshot(): VaultMergeSnapshot {
  return snapshot;
}

function getVaultMergeServerSnapshot(): VaultMergeSnapshot {
  return EMPTY_SNAPSHOT;
}

export function useVaultMerge(): VaultMergeSnapshot {
  return useSyncExternalStore(subscribeVaultMerge, getVaultMergeSnapshot, getVaultMergeServerSnapshot);
}

function rowId(row: any): string {
  return String(row?.$id || row?.id || '');
}

export function beginVaultMerge(seedId: string) {
  if (!seedId) return;
  state = {
    active: true,
    seedId,
    selectedIds: [seedId],
    rows: state.rows,
  };
  emit();
}

export function toggleVaultMergeId(id: string) {
  if (!state.active || !id) return;
  const has = state.selectedIds.includes(id);
  const selectedIds = has
    ? state.selectedIds.filter((entry) => entry !== id)
    : [...state.selectedIds, id];

  if (selectedIds.length === 0) {
    state = { active: false, seedId: null, selectedIds: [], rows: {} };
  } else {
    const seedId = state.seedId && selectedIds.includes(state.seedId) ? state.seedId : selectedIds[0];
    state = { ...state, seedId, selectedIds };
  }
  emit();
}

export function cancelVaultMerge() {
  if (!state.active && state.selectedIds.length === 0) return;
  state = { active: false, seedId: null, selectedIds: [], rows: {} };
  emit();
}

function poolSignature(rows: Record<string, any>): string {
  return Object.keys(rows)
    .sort()
    .map((id) => {
      const row = rows[id];
      return `${id}:${row?.updatedAt || row?.$updatedAt || ''}:${row?.dek ? 1 : 0}`;
    })
    .join('|');
}

/**
 * Keeps the merge panel pointed at the live vault rows for the active
 * workspace. Called by the vault page whenever its scoped list changes.
 */
export function syncVaultMergePool(rows: any[] | null | undefined) {
  const nextRows: Record<string, any> = {};
  for (const row of rows || []) {
    const id = rowId(row);
    if (id) nextRows[id] = row;
  }

  const previousSignature = poolSignature(state.rows);
  const nextSignature = poolSignature(nextRows);
  if (previousSignature === nextSignature) return;

  if (!state.active) {
    state = { ...state, rows: nextRows };
    emit();
    return;
  }

  const selectedIds = state.selectedIds.filter((id) => Boolean(nextRows[id]));
  if (selectedIds.length === 0) {
    state = { active: false, seedId: null, selectedIds: [], rows: nextRows };
    emit();
    return;
  }

  const seedId = state.seedId && selectedIds.includes(state.seedId) ? state.seedId : selectedIds[0];
  state = { active: true, seedId, selectedIds, rows: nextRows };
  emit();
}
