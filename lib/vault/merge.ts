/**
 * Vault secret merge analysis.
 *
 * Merging is intentionally conservative: every shared key with two different
 * values is a conflict. A merge only completes automatically when there are no
 * conflicts; otherwise the user must explicitly force it, in which case the most
 * recently updated secret wins each conflict. Conflicts never carry plaintext
 * values into the UI — only key names and participating secrets.
 */

import type { EnvField } from '@/lib/vault/parse-env';

export type MergeConflictKind = 'core' | 'customField' | 'type';

export interface VaultMergeCandidate {
  id: string;
  name: string;
  username: string;
  password: string;
  url: string;
  notes: string;
  customFields: EnvField[];
  cardNumber: string;
  cardholderName: string;
  cardExpiry: string;
  cardCVV: string;
  cardPIN: string;
  itemType: string;
  isEnv: boolean;
  tags: string[];
  updatedAt: string;
}

export interface MergeConflictParticipant {
  candidateId: string;
  candidateName: string;
  updatedAt: string;
}

export interface VaultMergeConflict {
  key: string;
  label: string;
  kind: MergeConflictKind;
  participants: MergeConflictParticipant[];
  winnerId: string;
  winnerName: string;
}

export interface VaultMergeDraft {
  name: string;
  username: string;
  password: string;
  url: string;
  notes: string;
  customFields: EnvField[];
  cardNumber: string;
  cardholderName: string;
  cardExpiry: string;
  cardCVV: string;
  cardPIN: string;
  itemType: string;
  isEnv: boolean;
  tags: string[];
  mergedFromIds: string[];
}

export interface VaultMergeAnalysis {
  candidates: VaultMergeCandidate[];
  conflicts: VaultMergeConflict[];
  mergeable: boolean;
  draft: VaultMergeDraft;
  stats: { secrets: number; fields: number; customFields: number; notes: number };
  conflictingIds: string[];
}

const CORE_FIELDS = [
  { key: 'username', label: 'Username' },
  { key: 'password', label: 'Password' },
  { key: 'url', label: 'Website URL' },
  { key: 'cardNumber', label: 'Card number' },
  { key: 'cardholderName', label: 'Cardholder name' },
  { key: 'cardExpiry', label: 'Card expiry' },
  { key: 'cardCVV', label: 'Card CVV' },
  { key: 'cardPIN', label: 'Card PIN' },
] as const;

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : value == null ? '' : String(value).trim();
}

function timeOf(candidate: VaultMergeCandidate): number {
  const parsed = Date.parse(candidate.updatedAt || '');
  return Number.isFinite(parsed) ? parsed : 0;
}

function oldestFirst(candidates: VaultMergeCandidate[]): VaultMergeCandidate[] {
  return candidates
    .map((candidate, index) => ({ candidate, index }))
    .sort((a, b) => timeOf(a.candidate) - timeOf(b.candidate) || a.index - b.index)
    .map((entry) => entry.candidate);
}

function participant(candidate: VaultMergeCandidate): MergeConflictParticipant {
  return {
    candidateId: candidate.id,
    candidateName: candidate.name || 'Untitled secret',
    updatedAt: candidate.updatedAt,
  };
}

function newestWithValue(
  ordered: VaultMergeCandidate[],
  read: (candidate: VaultMergeCandidate) => string,
): VaultMergeCandidate | null {
  for (let i = ordered.length - 1; i >= 0; i -= 1) {
    if (read(ordered[i]).length > 0) return ordered[i];
  }
  return null;
}

/**
 * Analyzes a set of decrypted candidates and produces both the conflict list and
 * the merged draft. The draft always resolves conflicts newest-wins so the force
 * path and the conflict-free path share one deterministic result.
 */
export function analyzeVaultMerge(candidates: VaultMergeCandidate[]): VaultMergeAnalysis {
  const ordered = oldestFirst(candidates);
  const conflicts: VaultMergeConflict[] = [];

  for (const field of CORE_FIELDS) {
    const read = (candidate: VaultMergeCandidate) => text((candidate as any)[field.key]);
    const values = candidates.map(read);
    const distinct = new Set(values.filter((value) => value.length > 0));
    if (distinct.size < 2) continue;

    const winner = newestWithValue(ordered, read);
    if (!winner) continue;
    conflicts.push({
      key: `core:${field.key}`,
      label: field.label,
      kind: 'core',
      participants: candidates.filter((candidate) => read(candidate).length > 0).map(participant),
      winnerId: winner.id,
      winnerName: winner.name || 'Untitled secret',
    });
  }

  const types = new Set(candidates.map((candidate) => text(candidate.itemType) || 'login'));
  if (types.size > 1) {
    const winner = newestWithValue(ordered, (candidate) => text(candidate.itemType));
    if (winner) {
      conflicts.push({
        key: 'type:itemType',
        label: 'Secret type',
        kind: 'type',
        participants: candidates.map(participant),
        winnerId: winner.id,
        winnerName: winner.name || 'Untitled secret',
      });
    }
  }

  const fieldOrder: string[] = [];
  const fieldEntries = new Map<string, Array<{ candidate: VaultMergeCandidate; value: string }>>();
  for (const candidate of candidates) {
    for (const field of candidate.customFields) {
      const label = text(field.label);
      if (!label) continue;
      const entries = fieldEntries.get(label);
      if (entries) {
        entries.push({ candidate, value: field.value });
      } else {
        fieldEntries.set(label, [{ candidate, value: field.value }]);
        fieldOrder.push(label);
      }
    }
  }

  for (const label of fieldOrder) {
    const entries = fieldEntries.get(label) || [];
    const distinct = new Set(entries.map((entry) => entry.value));
    if (distinct.size < 2) continue;

    const winner = newestWithValue(ordered, (candidate) =>
      text(candidate.customFields.find((field) => text(field.label) === label)?.value),
    );
    if (!winner) continue;
    conflicts.push({
      key: `field:${label}`,
      label,
      kind: 'customField',
      participants: entries.map((entry) => participant(entry.candidate)),
      winnerId: winner.id,
      winnerName: winner.name || 'Untitled secret',
    });
  }

  // Merge fields oldest → newest so a newer value overwrites an older one.
  const mergedFields = new Map<string, EnvField>();
  const mergedFieldOrder: string[] = [];
  for (const candidate of ordered) {
    for (const field of candidate.customFields) {
      const label = text(field.label);
      if (!label) continue;
      const existing = mergedFields.get(label);
      if (existing) {
        existing.value = field.value;
      } else {
        mergedFields.set(label, { id: field.id || `merge-${label}`, label, value: field.value });
        mergedFieldOrder.push(label);
      }
    }
  }
  const customFields = mergedFieldOrder.map((label) => mergedFields.get(label)!);

  const pickCore = (key: (typeof CORE_FIELDS)[number]['key']): string => {
    const winner = newestWithValue(ordered, (candidate) => text((candidate as any)[key]));
    return winner ? text((winner as any)[key]) : '';
  };

  const noteParts: string[] = [];
  for (const candidate of ordered) {
    const note = text(candidate.notes);
    if (note && !noteParts.includes(note)) noteParts.push(note);
  }

  const tagSet: string[] = [];
  for (const candidate of candidates) {
    for (const tag of candidate.tags) {
      const value = text(tag);
      if (value && !tagSet.includes(value)) tagSet.push(value);
    }
  }

  const nameWinner = newestWithValue(
    ordered,
    (candidate) => text(candidate.name),
  );
  const typeWinner = newestWithValue(ordered, (candidate) => text(candidate.itemType));

  const draft: VaultMergeDraft = {
    name: nameWinner ? text(nameWinner.name) : 'Merged secret',
    username: pickCore('username'),
    password: pickCore('password'),
    url: pickCore('url'),
    notes: noteParts.join('\n\n---\n\n'),
    customFields,
    cardNumber: pickCore('cardNumber'),
    cardholderName: pickCore('cardholderName'),
    cardExpiry: pickCore('cardExpiry'),
    cardCVV: pickCore('cardCVV'),
    cardPIN: pickCore('cardPIN'),
    itemType: typeWinner ? text(typeWinner.itemType) : 'login',
    isEnv: candidates.length > 0 && candidates.every((candidate) => candidate.isEnv),
    tags: tagSet,
    mergedFromIds: candidates.map((candidate) => candidate.id),
  };

  const conflictingIds = Array.from(
    new Set(conflicts.flatMap((conflict) => conflict.participants.map((entry) => entry.candidateId))),
  );

  const coreFieldsWithValues = CORE_FIELDS.filter((field) => text((draft as any)[field.key]).length > 0).length;

  return {
    candidates,
    conflicts,
    mergeable: conflicts.length === 0,
    draft,
    stats: {
      secrets: candidates.length,
      fields: coreFieldsWithValues + customFields.length,
      customFields: customFields.length,
      notes: noteParts.length,
    },
    conflictingIds,
  };
}
