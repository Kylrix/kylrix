import type { PublicResourceType } from './resource-types';

/**
 * Vault share links are only useful when they carry the wrapped-DEK fragment:
 * `/vault/<id>/<fragment>` and `/vault/totp/<id>/<fragment>`.
 *
 * A bare `/vault/<id>` cannot decrypt the row, so every UI surface that copies
 * or sends a vault link must go through these builders. Never fall back to
 * `buildPublicResourceUrl` for these types.
 */
export function isSecureVaultShareType(type: PublicResourceType | string): boolean {
  return type === 'credential' || type === 'totp';
}

const CREDENTIAL_SEALED_FIELDS = [
  'name', 'url', 'username', 'password', 'notes', 'customFields',
  'cardNumber', 'cardholderName', 'cardExpiry', 'cardCVV', 'cardPIN',
] as const;

async function decryptWrappedDek(wrappedDek: string): Promise<string> {
  const { decryptField } = await import('@/lib/masterpass-crypto');
  try {
    return await decryptField(wrappedDek);
  } catch {
    throw new Error('Unlock your vault to copy this share link');
  }
}

/**
 * Managed-key rows often carry the wrapped DEK inside `metadata` rather than
 * top-level `dek`. Read both so a share copy never triggers an unnecessary
 * reseal round-trip.
 */
function readWrappedDek(row: any): string | null {
  const direct = row?.dek;
  if (typeof direct === 'string' && direct.trim()) return direct;
  let meta = row?.metadata;
  if (!meta) return null;
  if (typeof meta === 'string') {
    try {
      meta = JSON.parse(meta);
    } catch {
      return null;
    }
  }
  const dek = meta?.dek;
  return typeof dek === 'string' && dek.trim() ? dek : null;
}

/**
 * Public credential URL with DEK fragment. Rows without a wrapped DEK are
 * sealed server-side with the unlocked MEK, then the returned DEK is decrypted
 * locally. Mutates `credential.dek` so repeat copies skip the reseal.
 */
export async function buildCredentialShareUrl(credential: any): Promise<string> {
  const { masterPassCrypto, decryptField, looksEncrypted } = await import('@/lib/masterpass-crypto');
  const { buildPublicResourceUrl } = await import('@/lib/share/public-url');
  const { encodeDekFragment } = await import('@/lib/share/dek-fragment');

  let currentDek: string | null = readWrappedDek(credential);
  if (!currentDek) {
    const rawMek = await masterPassCrypto.exportKey();
    if (!rawMek) throw new Error('Unlock your vault to create a share link');
    const mek = btoa(String.fromCharCode(...new Uint8Array(rawMek)));

    const payload: Record<string, any> = {};
    // Re-seal every encrypted field so a DEK refresh cannot leave stale fields.
    for (const field of CREDENTIAL_SEALED_FIELDS) {
      const val = credential[field];
      if (val === undefined || val === null || val === '') continue;
      if (typeof val === 'string' && looksEncrypted(val)) {
        try {
          payload[field] = await decryptField(val);
        } catch {
          if (!masterPassCrypto.isVaultUnlocked()) {
            throw new Error('Unlock your vault to create a share link');
          }
          payload[field] = val;
        }
      } else {
        payload[field] = val;
      }
    }

    const { prepareCredentialShareDekAction } = await import('@/lib/actions/vault-share-actions');
    const prepared = await prepareCredentialShareDekAction(credential.$id, payload, mek);
    currentDek = prepared.dek;
    credential.dek = currentDek;
  }

  const dekBase64 = await decryptWrappedDek(currentDek);
  const baseUrl = buildPublicResourceUrl('credential', credential.$id);
  // Keys live in the fragment so browsers never send them to servers, logs,
  // or third-party Referer headers.
  return `${baseUrl}#${encodeDekFragment(dekBase64)}`;
}

/**
 * Public TOTP seed URL with DEK fragment. Same reseal fallback as credentials
 * for legacy rows that predate wrapped DEKs.
 */
export async function buildTotpShareUrl(totp: any): Promise<string> {
  const { masterPassCrypto, looksEncrypted } = await import('@/lib/masterpass-crypto');
  const { buildPublicResourceUrl } = await import('@/lib/share/public-url');
  const { encodeDekFragment } = await import('@/lib/share/dek-fragment');

  let currentDek: string | null = readWrappedDek(totp);
  if (!currentDek) {
    if (!totp.secretKey || looksEncrypted(totp.secretKey)) {
      throw new Error('Unlock your vault to create a share link');
    }
    const rawMek = await masterPassCrypto.exportKey();
    if (!rawMek) throw new Error('Unlock your vault to create a share link');
    const mek = btoa(String.fromCharCode(...new Uint8Array(rawMek)));

    const payload: Record<string, any> = { secretKey: String(totp.secretKey) };
    if (totp.issuer && !looksEncrypted(totp.issuer)) payload.issuer = String(totp.issuer);
    if (totp.accountName && !looksEncrypted(totp.accountName)) payload.accountName = String(totp.accountName);
    if (totp.url && !looksEncrypted(totp.url)) payload.url = String(totp.url);

    const { prepareTotpShareDekAction } = await import('@/lib/actions/vault-share-actions');
    const prepared = await prepareTotpShareDekAction(totp.$id, payload, mek);
    currentDek = prepared.dek;
    totp.dek = currentDek;
  }

  const dekBase64 = await decryptWrappedDek(currentDek);
  const baseUrl = buildPublicResourceUrl('totp', totp.$id);
  return `${baseUrl}#${encodeDekFragment(dekBase64)}`;
}

/** Dispatcher for callers holding a row of unknown vault kind. */
export async function buildVaultShareUrl(
  resourceType: PublicResourceType | string,
  row: any,
): Promise<string> {
  if (resourceType === 'totp') return buildTotpShareUrl(row);
  return buildCredentialShareUrl(row);
}
