/**
 * Dual-key vault decryption helpers.
 *
 * Vault rows can be sealed with the user's master key OR a workspace key, and the
 * front-end can be unlocked through either masterPassCrypto (user MEK) or
 * ecosystemSecurity (workspace / ecosystem unlock). Display code must try both or
 * freshly created secrets render as raw ciphertext ("Encrypted Secret" / gibberish)
 * whenever the unlock happened on the layer it does not consult.
 */

async function importDekKey(dekBase64: string): Promise<CryptoKey> {
  const rawKey = new Uint8Array(atob(dekBase64).split('').map((c) => c.charCodeAt(0)));
  return crypto.subtle.importKey('raw', rawKey as any, { name: 'AES-GCM', length: 256 }, true, ['decrypt']);
}

/**
 * Unwraps a MEK-wrapped DEK, trying the user's master key first and the workspace
 * key second. Returns null when neither key can open it.
 */
export async function unwrapCredentialDek(wrappedDek: string, workspace?: any): Promise<CryptoKey | null> {
  if (!wrappedDek || typeof wrappedDek !== 'string' || wrappedDek.trim().length === 0) return null;
  try {
    const { decryptField } = await import('@/lib/masterpass-crypto');
    return await importDekKey(await decryptField(wrappedDek));
  } catch {}
  try {
    const { ecosystemSecurity } = await import('@/lib/ecosystem/security');
    const dekBase64 = await ecosystemSecurity.decryptWithWorkspace(wrappedDek, workspace);
    if (dekBase64) return await importDekKey(dekBase64);
  } catch {}
  return null;
}

/**
 * Decrypts one field. When dekKey is present the field was DEK-sealed; otherwise it
 * is a legacy MEK-direct row and we try the user MEK, then the workspace path.
 */
export async function decryptCredentialField(
  value: string,
  dekKey: CryptoKey | null,
  workspace?: any,
): Promise<string> {
  if (dekKey) {
    try {
      const dataBytes = atob(value).split('').map((c) => c.charCodeAt(0));
      const dataIv = new Uint8Array(dataBytes.slice(0, 16));
      const dataEncrypted = new Uint8Array(dataBytes.slice(16));
      const dec = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: dataIv }, dekKey, dataEncrypted);
      return new TextDecoder().decode(dec);
    } catch {}
  }
  try {
    const { decryptField } = await import('@/lib/masterpass-crypto');
    return await decryptField(value);
  } catch {}
  try {
    const { ecosystemSecurity } = await import('@/lib/ecosystem/security');
    return await ecosystemSecurity.decryptWithWorkspace(value, workspace);
  } catch {}
  throw new Error('No available key can decrypt this field');
}
