import {
  bytesToBase64,
  decodeDekFragment,
  encodeDekFragment,
  encryptWithDek,
  sealFields,
  TOTP_FIELDS,
  unwrapDekBase64,
  VAULT_ENCRYPTED_FIELDS,
} from './vault-crypto'
import { createTotpTempShare, prepareTotpShareDek, prepareVaultShareDek } from '../server/vault'

type ShareRow = {
  id: string
  dek?: string | null
  metadata?: string | null
  pendingMetadata?: string | null
}

export function parseMetadataObject(raw: string | null | undefined): Record<string, unknown> {
  if (!raw) return {}
  try {
    const parsed: unknown = JSON.parse(raw)
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>
    }
  } catch {
    /* ignore malformed metadata */
  }
  return {}
}

export function mergeMetadataJson(
  raw: string | null | undefined,
  patch: Record<string, unknown>,
): string {
  return JSON.stringify({ ...parseMetadataObject(raw), ...patch })
}

export function readWrappedDek(row: ShareRow): string | null {
  if (typeof row.dek === 'string' && row.dek.trim()) return row.dek.trim()
  for (const source of [row.metadata, row.pendingMetadata]) {
    const meta = parseMetadataObject(source)
    const dek = meta.dek
    if (typeof dek === 'string' && dek.trim()) return dek.trim()
  }
  return null
}

export type PreparedShareLink = {
  url: string
  wrappedDek: string | null
  metadata: string | null
  fields: Record<string, string | null> | null
}

export type VaultSealedFieldPatch = {
  name?: string
  username?: string | null
  password?: string | null
  url?: string | null
  notes?: string | null
  customFields?: string | null
  cardNumber?: string | null
  cardholderName?: string | null
  cardExpiry?: string | null
  cardCVV?: string | null
  cardPIN?: string | null
}

export type TotpSealedFieldPatch = {
  issuer?: string | null
  accountName?: string | null
  url?: string | null
  encryptedSecret?: string
}

export function sealedVaultFieldPatch(
  fields: Partial<Record<string, string | null>> | null | undefined,
  fallbackName: string,
): VaultSealedFieldPatch {
  if (!fields) return {}
  const patch: VaultSealedFieldPatch = {}
  if (fields.name !== undefined) patch.name = fields.name ?? fallbackName
  if (fields.username !== undefined) patch.username = fields.username ?? null
  if (fields.password !== undefined) patch.password = fields.password ?? null
  if (fields.url !== undefined) patch.url = fields.url ?? null
  if (fields.notes !== undefined) patch.notes = fields.notes ?? null
  if (fields.customFields !== undefined) patch.customFields = fields.customFields ?? null
  if (fields.cardNumber !== undefined) patch.cardNumber = fields.cardNumber ?? null
  if (fields.cardholderName !== undefined) patch.cardholderName = fields.cardholderName ?? null
  if (fields.cardExpiry !== undefined) patch.cardExpiry = fields.cardExpiry ?? null
  if (fields.cardCVV !== undefined) patch.cardCVV = fields.cardCVV ?? null
  if (fields.cardPIN !== undefined) patch.cardPIN = fields.cardPIN ?? null
  return patch
}

export function sealedTotpFieldPatch(
  fields: Partial<Record<string, string | null>> | null | undefined,
): TotpSealedFieldPatch {
  if (!fields) return {}
  const patch: TotpSealedFieldPatch = {}
  if (fields.issuer !== undefined) patch.issuer = fields.issuer ?? null
  if (fields.accountName !== undefined) patch.accountName = fields.accountName ?? null
  if (fields.url !== undefined) patch.url = fields.url ?? null
  if (typeof fields.secretKey === 'string' && fields.secretKey) {
    patch.encryptedSecret = fields.secretKey
  }
  return patch
}

async function unwrapDekOrThrow(
  wrappedDek: string,
  mek: Uint8Array<ArrayBuffer>,
  aad?: string | null,
): Promise<string> {
  const dek = await unwrapDekBase64({ dek: wrappedDek }, mek, aad ?? undefined)
  if (!dek) throw new Error('Unlock your vault to create a share link')
  return dek
}

export function buildPublicOriginPath(kind: 'vault' | 'totp', id: string): string {
  const base = typeof window !== 'undefined' ? window.location.origin : ''
  return kind === 'totp' ? `${base}/code/${id}` : `${base}/vault/${id}`
}

export async function buildCredentialShareLink(
  row: ShareRow,
  mek: Uint8Array<ArrayBuffer>,
  aad?: string | null,
  dekAad?: string | null,
): Promise<PreparedShareLink> {
  const existingDek = readWrappedDek(row)
  let wrappedDek = existingDek
  let metadata: string | null = null
  let fields: Record<string, string | null> | null = null
  if (!wrappedDek) {
    if (aad || dekAad) {
      throw new Error('This workspace item is missing its encrypted data key')
    }
    const prepared = await prepareVaultShareDek({
      data: { id: row.id, mek: bytesToBase64(mek), fields: {} },
    })
    wrappedDek = prepared.dek
    metadata = prepared.metadata
    fields = prepared.fields
  }
  const dekBase64 = await unwrapDekOrThrow(wrappedDek, mek, dekAad ?? aad)
  const baseUrl = buildPublicOriginPath('vault', row.id)
  return {
    url: `${baseUrl}#${encodeDekFragment(dekBase64)}`,
    wrappedDek,
    metadata,
    fields,
  }
}

export async function buildTotpShareLink(
  row: ShareRow,
  mek: Uint8Array<ArrayBuffer>,
  aad?: string | null,
  dekAad?: string | null,
): Promise<PreparedShareLink> {
  const existingDek = readWrappedDek(row)
  let wrappedDek = existingDek
  let metadata: string | null = null
  let fields: Record<string, string | null> | null = null
  if (!wrappedDek) {
    if (aad || dekAad) {
      throw new Error('This workspace authenticator is missing its encrypted data key')
    }
    const prepared = await prepareTotpShareDek({
      data: { id: row.id, mek: bytesToBase64(mek), fields: {} },
    })
    wrappedDek = prepared.dek
    metadata = prepared.metadata
    fields = prepared.fields
  }
  const dekBase64 = await unwrapDekOrThrow(wrappedDek, mek, dekAad ?? aad)
  const baseUrl = buildPublicOriginPath('totp', row.id)
  return {
    url: `${baseUrl}#${encodeDekFragment(dekBase64)}`,
    wrappedDek,
    metadata,
    fields,
  }
}

/**
 * Re-encrypt with a fresh DEK when a share is revoked so previously copied
 * links and keys cannot decrypt the item after sharing is turned back on.
 */
export async function rotateVaultShareDek(
  row: ShareRow,
  mek: Uint8Array<ArrayBuffer>,
): Promise<PreparedShareLink> {
  const prepared = await prepareVaultShareDek({
    data: { id: row.id, mek: bytesToBase64(mek), fields: {}, rotate: true },
  })
  return {
    url: '',
    wrappedDek: prepared.dek,
    metadata: prepared.metadata,
    fields: prepared.fields,
  }
}

export async function rotateTotpShareDek(
  row: ShareRow,
  mek: Uint8Array<ArrayBuffer>,
): Promise<PreparedShareLink> {
  const prepared = await prepareTotpShareDek({
    data: { id: row.id, mek: bytesToBase64(mek), fields: {}, rotate: true },
  })
  return {
    url: '',
    wrappedDek: prepared.dek,
    metadata: prepared.metadata,
    fields: prepared.fields,
  }
}

export async function buildTotpTempShareUrl(input: {  id: string
  secretKey: string
  digits?: number
  period?: number
  algorithm?: string
  now?: number
}): Promise<string> {
  const seed = input.secretKey.trim()
  if (!seed) throw new Error('Unlock your vault to create a temporary link')
  const payload = {
    seed,
    start: input.now ?? Date.now(),
    digits: input.digits || 6,
    step: input.period || 30,
    algo: input.algorithm || 'SHA1',
  }
  // The DEK lives only in the URL fragment; the server stores ciphertext alone.
  const key = bytesToBase64(crypto.getRandomValues(new Uint8Array(32)))
  const ciphertext = await encryptWithDek(JSON.stringify(payload), key)
  const { token } = await createTotpTempShare({ data: { id: input.id, ciphertext } })
  return `${buildPublicOriginPath('totp', input.id)}/temp/${token}#${encodeDekFragment(key)}`
}

export { decodeDekFragment }


export async function rotateVaultShareDekWithKey(
  fields: Record<string, string | null> | null | undefined,
  key: Uint8Array<ArrayBuffer>,
  aad?: string | null,
  dekAad?: string | null,
): Promise<{ wrappedDek: string; fields: Record<string, string | null> } | null> {
  if (!fields) return null
  const input: Record<string, string | null> = {}
  for (const field of VAULT_ENCRYPTED_FIELDS) input[field] = fields[field] ?? null
  const { encryptedFields, wrappedDek } = await sealFields(
    input,
    VAULT_ENCRYPTED_FIELDS,
    key,
    null,
    aad ?? undefined,
    dekAad ?? aad ?? undefined,
  )
  return { wrappedDek, fields: encryptedFields }
}

export async function rotateTotpShareDekWithKey(
  fields: Record<string, string | null> | null | undefined,
  key: Uint8Array<ArrayBuffer>,
  aad?: string | null,
  dekAad?: string | null,
): Promise<{ wrappedDek: string; fields: Record<string, string | null> } | null> {
  if (!fields) return null
  const input: Record<string, string | null> = {}
  for (const field of TOTP_FIELDS) input[field] = fields[field] ?? null
  const { encryptedFields, wrappedDek } = await sealFields(
    input,
    TOTP_FIELDS,
    key,
    null,
    aad ?? undefined,
    dekAad ?? aad ?? undefined,
  )
  return { wrappedDek, fields: encryptedFields }
}
