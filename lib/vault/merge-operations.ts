/**
 * Vault merge crypto bridge.
 *
 * Decrypts candidate rows into plaintext merge candidates (RAM only) and seals
 * the merged draft as a brand-new zero-knowledge vault item. Nothing here ever
 * writes plaintext to disk.
 */

import { ecosystemSecurity } from '@/lib/ecosystem/security';
import { looksEncrypted } from '@/lib/masterpass-crypto';
import { sealRowFields } from '@/lib/api/vault-crypto';
import { decryptCredentialField, unwrapCredentialDek } from '@/lib/vault/credential-decrypt';
import {
  ENV_CUSTOM_FIELDS_SOFT_MAX_CHARS,
  measureEnvFieldsJson,
  normalizeCustomFields,
} from '@/lib/vault/parse-env';
import type { VaultMergeCandidate, VaultMergeDraft } from '@/lib/vault/merge';

export class VaultMergeLockedError extends Error {
  constructor(message = 'Unlock the vault to merge these secrets.') {
    super(message);
    this.name = 'VaultMergeLockedError';
  }
}

function metaOf(row: any): Record<string, any> {
  const raw = row?.metadata;
  if (!raw) return {};
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw) || {};
    } catch {
      return {};
    }
  }
  return typeof raw === 'object' ? raw : {};
}

function tagsOf(row: any): string[] {
  const raw = row?.tags;
  if (Array.isArray(raw)) return raw.map((tag) => String(tag)).filter(Boolean);
  if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed.map((tag) => String(tag)).filter(Boolean);
    } catch {}
    return raw
      .split(',')
      .map((tag) => tag.trim())
      .filter(Boolean);
  }
  return [];
}

function updatedAtOf(row: any): string {
  return String(row?.updatedAt || row?.$updatedAt || row?.createdAt || row?.$createdAt || '');
}

/**
 * Decrypts one vault row into a merge candidate. Encrypted fields that no
 * available key can open abort the merge with `VaultMergeLockedError` instead
 * of letting ciphertext leak into the merged record.
 */
export async function decryptVaultMergeCandidate(
  row: any,
  workspace?: any,
): Promise<VaultMergeCandidate> {
  const id = String(row?.$id || row?.id || '');
  if (!id) throw new Error('Cannot merge a secret without an id.');

  const dekKey = await unwrapCredentialDek(row?.dek, workspace);

  const read = async (field: string): Promise<string> => {
    const raw = row?.[field];
    const value = typeof raw === 'string' ? raw : raw == null ? '' : String(raw);
    if (!value.trim()) return '';
    if (!looksEncrypted(value)) return value;
    try {
      return await decryptCredentialField(value, dekKey, workspace);
    } catch {
      throw new VaultMergeLockedError();
    }
  };

  const [name, username, password, url, notes, customFieldsRaw, cardNumber, cardholderName, cardExpiry, cardCVV, cardPIN] =
    await Promise.all([
      read('name'),
      read('username'),
      read('password'),
      read('url'),
      read('notes'),
      read('customFields'),
      read('cardNumber'),
      read('cardholderName'),
      read('cardExpiry'),
      read('cardCVV'),
      read('cardPIN'),
    ]);

  const meta = metaOf(row);
  const isEnv = Boolean(row?.isEnv ?? meta.isEnv ?? false);
  const itemType = String(row?.itemType || row?.type || meta.itemType || (isEnv ? 'env' : 'login'));

  return {
    id,
    name: name || 'Untitled secret',
    username,
    password,
    url,
    notes,
    customFields: normalizeCustomFields(customFieldsRaw),
    cardNumber,
    cardholderName,
    cardExpiry,
    cardCVV,
    cardPIN,
    itemType,
    isEnv,
    tags: tagsOf(row),
    updatedAt: updatedAtOf(row),
  };
}

export interface SealedVaultMergeRecord {
  name: string;
  username: string | null;
  password: string | null;
  url: string | null;
  notes: string | null;
  customFields: string | null;
  cardNumber: string | null;
  cardholderName: string | null;
  cardExpiry: string | null;
  cardCVV: string | null;
  cardPIN: string | null;
  itemType: string;
  isEnv: boolean;
  tags?: string[];
  storageVersion: 2;
  dek: string;
  createdAt: string;
  updatedAt: string;
}

/**
 * Seals the merged draft as a fresh zero-knowledge credential payload.
 * The merged secret always gets a new DEK — it is a new item, not an edit.
 */
export async function sealVaultMergeDraft(draft: VaultMergeDraft): Promise<SealedVaultMergeRecord> {
  const masterKey = ecosystemSecurity.getMasterKey();
  if (!masterKey) throw new VaultMergeLockedError('Vault locked — unlock to save the merged secret.');

  if (draft.isEnv && measureEnvFieldsJson(draft.customFields) > ENV_CUSTOM_FIELDS_SOFT_MAX_CHARS) {
    throw new Error('Merged environment bundle is too large. Merge fewer secrets at once.');
  }

  const rawMasterKey = new Uint8Array(await crypto.subtle.exportKey('raw', masterKey));
  const customFieldsJson = draft.customFields.length > 0 ? JSON.stringify(draft.customFields) : undefined;

  const payload: Record<string, unknown> = {
    name: draft.name || 'Merged secret',
    username: draft.username || undefined,
    password: draft.password || undefined,
    url: draft.url || undefined,
    notes: draft.notes || undefined,
    customFields: customFieldsJson,
    cardNumber: draft.cardNumber || undefined,
    cardholderName: draft.cardholderName || undefined,
    cardExpiry: draft.cardExpiry || undefined,
    cardCVV: draft.cardCVV || undefined,
    cardPIN: draft.cardPIN || undefined,
  };

  const fields = [
    'name',
    'username',
    'password',
    'url',
    'notes',
    'customFields',
    'cardNumber',
    'cardholderName',
    'cardExpiry',
    'cardCVV',
    'cardPIN',
  ];

  const { encryptedFields, wrappedDek } = await sealRowFields(payload, fields, rawMasterKey);
  const now = new Date().toISOString();

  return {
    name: encryptedFields.name || draft.name || 'Merged secret',
    username: encryptedFields.username ?? null,
    password: encryptedFields.password ?? null,
    url: encryptedFields.url ?? null,
    notes: encryptedFields.notes ?? null,
    customFields: encryptedFields.customFields ?? null,
    cardNumber: encryptedFields.cardNumber ?? null,
    cardholderName: encryptedFields.cardholderName ?? null,
    cardExpiry: encryptedFields.cardExpiry ?? null,
    cardCVV: encryptedFields.cardCVV ?? null,
    cardPIN: encryptedFields.cardPIN ?? null,
    itemType: draft.itemType || 'login',
    isEnv: draft.isEnv,
    tags: draft.tags.length > 0 ? draft.tags : undefined,
    storageVersion: 2,
    dek: wrappedDek,
    createdAt: now,
    updatedAt: now,
  };
}
