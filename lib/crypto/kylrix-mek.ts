import crypto from 'crypto';

/**
 * Root key material supplied through the environment.
 *
 * Production must configure KYLRIX_MEK (64 hex chars or 32-byte base64).
 * Development falls back to a deterministic local key so clones work offline.
 */
export function getEnvRootKeyBuffer(): Buffer {
  const raw = (process.env.KYLRIX_MEK || '').trim();
  if (!raw) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('KYLRIX_MEK must be configured in production');
    }
    return crypto.createHash('sha256').update('kylrix-dev-master-encryption-key-local-only').digest();
  }
  return parseKeyMaterial(raw);
}

export function parseKeyMaterial(raw: string): Buffer {
  const clean = String(raw || '').trim();
  if (/^[0-9a-fA-F]{64}$/.test(clean)) {
    return Buffer.from(clean, 'hex');
  }
  if (clean.length === 44 && /^[A-Za-z0-9+/=]+$/.test(clean)) {
    return Buffer.from(clean, 'base64');
  }
  return crypto.createHash('sha256').update(clean).digest();
}

/**
 * Strict operator-input parser: only accepts real 32-byte key material.
 * Never hash arbitrary strings here — a password would silently become a
 * valid-looking key and make the escrow unrecoverable to the operator.
 */
export function parseStrictKeyMaterial(raw: string, label = 'Root key'): Buffer {
  const clean = String(raw || '').trim();
  if (clean.length === 0) {
    throw new Error(`${label} is required`);
  }
  if (/^[0-9a-fA-F]{64}$/.test(clean)) {
    return Buffer.from(clean, 'hex');
  }
  if (/^[A-Za-z0-9+/]{43}=?$/.test(clean)) {
    const decoded = Buffer.from(clean, 'base64');
    if (decoded.length === 32) return decoded;
  }
  throw new Error(`${label} must be 64 hex characters or a 32-byte base64 value`);
}

export function formatKeyMaterial(key: Buffer): string {
  return key.toString('hex');
}

export function fingerprintKey(key: Buffer): string {
  return crypto.createHash('sha256').update(key).digest('hex').slice(0, 16);
}

/**
 * AES-256-GCM envelope: `aes-gcm:<iv_base64>:<tag_base64>:<ciphertext_base64>`.
 * Used for seal-root and seal-key wrapping and for legacy KYLRIX_MEK escrow.
 */
export function encryptWithKey(plaintext: string, key: Buffer): string {
  if (!plaintext) return '';
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  let encrypted = cipher.update(plaintext, 'utf8', 'base64');
  encrypted += cipher.final('base64');
  const tag = cipher.getAuthTag();
  return `aes-gcm:${iv.toString('base64')}:${tag.toString('base64')}:${encrypted}`;
}

export function decryptWithKey(envelope: string, key: Buffer): string {
  return decryptEnvelope(envelope, key, null);
}

/**
 * AAD-bound envelope. The additional data binds the ciphertext to its row
 * (e.g. `kylrix:seal_root:v3` or `kylrix:sek:<userId>`), so swapping rows
 * between versions or users fails authentication instead of decrypting.
 */
export function encryptWithKeyAad(plaintext: string, key: Buffer, aad: string): string {
  return encryptEnvelope(plaintext, key, Buffer.from(aad, 'utf8'));
}

export function decryptWithKeyAad(envelope: string, key: Buffer, aad: string): string {
  return decryptEnvelope(envelope, key, Buffer.from(aad, 'utf8'));
}

function encryptEnvelope(plaintext: string, key: Buffer, aad: Buffer | null): string {
  if (!plaintext) return '';
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  if (aad) cipher.setAAD(aad);
  let encrypted = cipher.update(plaintext, 'utf8', 'base64');
  encrypted += cipher.final('base64');
  const tag = cipher.getAuthTag();
  return `aes-gcm:${iv.toString('base64')}:${tag.toString('base64')}:${encrypted}`;
}

function decryptEnvelope(envelope: string, key: Buffer, aad: Buffer | null): string {
  if (!envelope) return '';
  if (!envelope.startsWith('aes-gcm:')) {
    throw new Error('Invalid KYLRIX_MEK envelope format');
  }
  const parts = envelope.split(':');
  if (parts.length !== 4) {
    throw new Error('Malformed KYLRIX_MEK envelope format');
  }
  const [, ivB64, tagB64, ciphertextB64] = parts;
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivB64, 'base64'));
  if (aad) decipher.setAAD(aad);
  decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
  let decrypted = decipher.update(ciphertextB64, 'base64', 'utf8');
  decrypted += decipher.final('utf8');
  return decrypted;
}

/** Legacy escrow helpers sealed directly under the environment root key. */
export function encryptWithKylrixMek(plaintext: string): string {
  return encryptWithKey(plaintext, getEnvRootKeyBuffer());
}

export function decryptWithKylrixMek(envelope: string): string {
  return decryptWithKey(envelope, getEnvRootKeyBuffer());
}
