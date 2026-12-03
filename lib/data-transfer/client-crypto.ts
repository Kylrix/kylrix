'use client';

import { masterPassCrypto } from '@/lib/masterpass-crypto';
import { bundleHasEncryptedContent, type ExportRow, type KylrixExportBundle } from '@/lib/data-transfer/format';

const CREDENTIAL_FIELDS = [
  'name',
  'url',
  'username',
  'password',
  'notes',
  'customFields',
  'cardNumber',
  'cardholderName',
  'cardExpiry',
  'cardCVV',
  'cardPIN',
] as const;

const TOTP_FIELDS = ['issuer', 'accountName', 'secretKey', 'url'] as const;

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  return buffer;
}

function looksEncrypted(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (trimmed.length < 24) return false;
  return /^[A-Za-z0-9+/_=-]+$/.test(trimmed);
}

async function encryptWithKey(key: CryptoKey, plaintext: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(16));
  const encrypted = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: toArrayBuffer(iv) },
    key,
    toArrayBuffer(new TextEncoder().encode(plaintext)),
  );
  const combined = new Uint8Array(16 + encrypted.byteLength);
  combined.set(iv, 0);
  combined.set(new Uint8Array(encrypted), 16);
  return bytesToBase64(combined);
}

async function decryptWithKey(key: CryptoKey, ciphertextBase64: string): Promise<string> {
  const combined = base64ToBytes(ciphertextBase64);
  if (combined.length < 17) throw new Error('Ciphertext too short');
  const iv = combined.subarray(0, 16);
  const body = combined.subarray(16);
  const decrypted = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: toArrayBuffer(iv) },
    key,
    toArrayBuffer(body),
  );
  return new TextDecoder().decode(decrypted);
}

async function unwrapDek(wrappedDek: string, mek: CryptoKey): Promise<CryptoKey> {
  const rawDekBase64 = await decryptWithKey(mek, wrappedDek);
  const rawDek = base64ToBytes(rawDekBase64);
  return crypto.subtle.importKey('raw', toArrayBuffer(rawDek), { name: 'AES-GCM', length: 256 }, false, [
    'encrypt',
    'decrypt',
  ]);
}

async function wrapFreshDek(mek: CryptoKey): Promise<{ dek: CryptoKey; wrappedDek: string }> {
  const rawDek = crypto.getRandomValues(new Uint8Array(32));
  const dek = await crypto.subtle.importKey(
    'raw',
    toArrayBuffer(rawDek),
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
  const wrappedDek = await encryptWithKey(mek, bytesToBase64(rawDek));
  return { dek, wrappedDek };
}

async function mekKey(): Promise<CryptoKey> {
  if (!masterPassCrypto.isVaultUnlocked()) throw new Error('Vault is locked');
  const key = masterPassCrypto.getMasterKey();
  if (!key) throw new Error('Vault is locked');
  return key;
}

async function decryptNamedFields(
  row: ExportRow,
  dek: CryptoKey,
  fields: readonly string[],
): Promise<number> {
  let count = 0;
  for (const field of fields) {
    const value = row[field];
    if (!looksEncrypted(value)) continue;
    try {
      row[field] = await decryptWithKey(dek, String(value));
      count += 1;
    } catch {
      // Leave the original value in place when it does not belong to this key.
    }
  }
  return count;
}

/**
 * Opportunistically decrypts vault rows in a raw export bundle using the
 * unlocked master key. Rows that cannot be decrypted are left untouched.
 */
export async function decryptBundleSecrets(bundle: KylrixExportBundle): Promise<{ decrypted: number; failed: number }> {
  const mek = await mekKey();
  let decrypted = 0;
  let failed = 0;

  const decryptRows = async (rows: ExportRow[], fields: readonly string[]) => {
    for (const row of rows) {
      const wrapped = typeof row.dek === 'string' ? String(row.dek).trim() : '';
      if (!wrapped) {
        let touched = false;
        for (const field of fields) {
          const value = row[field];
          if (!looksEncrypted(value)) continue;
          try {
            row[field] = await masterPassCrypto.decryptData(String(value));
            touched = true;
          } catch {
            // ignore legacy values that are not decryptable
          }
        }
        if (touched) decrypted += 1;
        continue;
      }
      try {
        const dek = await unwrapDek(wrapped, mek);
        await decryptNamedFields(row, dek, fields);
        delete row.dek;
        decrypted += 1;
      } catch {
        failed += 1;
      }
    }
  };

  await decryptRows(bundle.data.vault.credentials, CREDENTIAL_FIELDS);
  await decryptRows(bundle.data.vault.totpSecrets, TOTP_FIELDS);

  bundle.plaintext = true;
  bundle.encrypted = bundleHasEncryptedContent(bundle);
  return { decrypted, failed };
}

/**
 * Encrypts plaintext vault rows before import so they match the at-rest
 * format produced by the rest of the app (per-row DEK wrapped by the MEK).
 */
export async function sealPlaintextBundleSecrets(bundle: KylrixExportBundle): Promise<void> {
  const credentials = bundle.data.vault.credentials || [];
  const codes = bundle.data.vault.totpSecrets || [];
  if (credentials.length === 0 && codes.length === 0) return;

  const mek = await mekKey();

  const sealRows = async (rows: ExportRow[], fields: readonly string[], fallbackTitle: string) => {
    for (const row of rows) {
      const existingDek = typeof row.dek === 'string' ? String(row.dek).trim() : '';
      if (existingDek) continue;

      const hasPlaintext = fields.some((field) => {
        const value = row[field];
        return value !== undefined && value !== null && String(value).trim().length > 0 && !looksEncrypted(value);
      });
      if (!hasPlaintext) continue;

      const { dek, wrappedDek } = await wrapFreshDek(mek);
      for (const field of fields) {
        const value = row[field];
        if (value === undefined || value === null || String(value).trim().length === 0) continue;
        const text = typeof value === 'object' ? JSON.stringify(value) : String(value);
        row[field] = await encryptWithKey(dek, text);
      }
      row.dek = wrappedDek;
      if (!row.name && !row.title) row.title = fallbackTitle;
    }
  };

  await sealRows(credentials, CREDENTIAL_FIELDS, 'Imported secret');
  await sealRows(codes, TOTP_FIELDS, 'Imported code');
}
