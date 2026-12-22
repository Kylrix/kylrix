import { argon2idAsync } from '@noble/hashes/argon2.js';

const IV_LENGTH = 16;
const ARGON2_SALT_LENGTH = 32;

function base64ToBytes(input: string): Uint8Array<ArrayBuffer> {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  const buffer = Buffer.from(padded, 'base64');
  return new Uint8Array(buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength));
}

function parseKeyToBytes(input: string): Uint8Array<ArrayBuffer> {
  let trimmed = input.trim();
  try {
    trimmed = decodeURIComponent(trimmed);
  } catch {
    /* keep raw */
  }
  if (/^[0-9a-fA-F]{64}$/.test(trimmed)) {
    const bytes = new Uint8Array(32);
    for (let index = 0; index < 32; index += 1) {
      bytes[index] = Number.parseInt(trimmed.slice(index * 2, index * 2 + 2), 16);
    }
    return bytes;
  }
  return base64ToBytes(trimmed);
}

function parseSalt(input: string): Uint8Array<ArrayBuffer> {
  const trimmed = input.trim();
  if (/^[0-9a-fA-F]{32,64}$/.test(trimmed)) {
    const bytes = new Uint8Array(trimmed.length / 2);
    for (let index = 0; index < bytes.length; index += 1) {
      bytes[index] = Number.parseInt(trimmed.slice(index * 2, index * 2 + 2), 16);
    }
    return bytes;
  }
  try {
    const bytes = base64ToBytes(trimmed);
    if (bytes.length > 0) return bytes;
  } catch {
    /* fall through to a text salt */
  }
  return new TextEncoder().encode(trimmed);
}

function paramsIndicateArgon(params: unknown): boolean {
  if (typeof params === 'string') return params.includes('Argon2id');
  if (params && typeof params === 'object' && 'algo' in params) {
    return (params as { algo?: unknown }).algo === 'Argon2id';
  }
  return false;
}

/**
 * Unwrap the MEK locally from the account's wrapped keychain blob. The server
 * never receives the master password and never returns a plaintext MEK.
 */
export async function deriveMekFromMasterPassword(input: {
  password: string;
  salt: string;
  wrappedKey: string;
  params?: unknown;
  isArgon?: boolean;
}): Promise<Uint8Array<ArrayBuffer> | null> {
  if (!input.password || !input.salt || !input.wrappedKey) return null;

  const saltBytes = parseSalt(input.salt);
  const isArgon = Boolean(
    input.isArgon ||
      saltBytes.length === ARGON2_SALT_LENGTH ||
      paramsIndicateArgon(input.params),
  );

  const wrapped = parseKeyToBytes(input.wrappedKey);
  if (wrapped.length <= IV_LENGTH) return null;
  const iv = new Uint8Array(wrapped.subarray(0, IV_LENGTH));
  const ciphertext = new Uint8Array(wrapped.subarray(IV_LENGTH));

  const tryDecrypt = async (rawKey: Uint8Array<ArrayBuffer>) => {
    const key = await crypto.subtle.importKey('raw', rawKey, { name: 'AES-GCM', length: 256 }, false, [
      'decrypt',
    ]);
    const decrypted = new Uint8Array(
      await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ciphertext),
    );
    if (decrypted.length === 32) return decrypted;
    try {
      const text = new TextDecoder().decode(decrypted);
      const parsed = parseKeyToBytes(text);
      if (parsed.length === 32) return parsed;
    } catch {
      /* fall through */
    }
    throw new Error('Derived vault key has invalid length');
  };

  if (isArgon) {
    try {
      const hash = await argon2idAsync(input.password, saltBytes, {
        t: 3,
        m: 65_536,
        p: 4,
        dkLen: 32,
      });
      return await tryDecrypt(new Uint8Array(hash));
    } catch {
      /* fall through to PBKDF2 */
    }
  }

  const baseMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(input.password),
    { name: 'PBKDF2' },
    false,
    ['deriveBits'],
  );
  for (const iterations of [600_000, 100_000]) {
    try {
      const bits = await crypto.subtle.deriveBits(
        { name: 'PBKDF2', salt: saltBytes, iterations, hash: 'SHA-256' },
        baseMaterial,
        256,
      );
      return await tryDecrypt(new Uint8Array(bits));
    } catch {
      /* try the next cost or give up */
    }
  }
  return null;
}

export function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}
