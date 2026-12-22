import { bytesToBase64, parseKeyToBytes } from './vault-crypto'

export const IDENTITY_KEY_ALGORITHM = 'X25519'
export const WORKSPACE_KEY_SCHEME = 'wdek_v1'
const ENVELOPE_ALGORITHM = 'X25519-HKDF-SHA256-AES-256-GCM'
const HKDF_INFO = new TextEncoder().encode('kylrix-workspace-wdek-v1')

export type WorkspaceKeyScheme = 'legacy' | 'pending' | 'wdek_v1'
export type PublicIdentityJwk = JsonWebKey
export type PrivateIdentityJwk = JsonWebKey

function base64ToBytes(value: string): Uint8Array<ArrayBuffer> {
  const normalized = value.trim().replace(/-/g, '+').replace(/_/g, '/')
  const binary = atob(normalized + '='.repeat((4 - (normalized.length % 4)) % 4))
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index)
  }
  return bytes
}

function toArrayBuffer(bytes: Uint8Array<ArrayBuffer>): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)
}

async function aesGcmEncrypt(
  plaintext: Uint8Array<ArrayBuffer>,
  keyBytes: Uint8Array<ArrayBuffer>,
): Promise<string> {
  const key = await crypto.subtle.importKey('raw', keyBytes, { name: 'AES-GCM' }, false, [
    'encrypt',
  ])
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plaintext),
  )
  const combined = new Uint8Array(iv.length + ciphertext.length)
  combined.set(iv, 0)
  combined.set(ciphertext, iv.length)
  return bytesToBase64(combined)
}

async function aesGcmDecrypt(
  combinedBase64: string,
  keyBytes: Uint8Array<ArrayBuffer>,
): Promise<Uint8Array<ArrayBuffer>> {
  const combined = base64ToBytes(combinedBase64)
  if (combined.length <= 12) throw new Error('Wrapped identity key is invalid')
  const iv = new Uint8Array(combined.subarray(0, 12))
  const ciphertext = new Uint8Array(combined.subarray(12))
  const key = await crypto.subtle.importKey('raw', keyBytes, { name: 'AES-GCM' }, false, [
    'decrypt',
  ])
  return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ciphertext))
}

export async function generateIdentityKeyPair(): Promise<{
  publicKey: PublicIdentityJwk
  privateKey: PrivateIdentityJwk
}> {
  const pair = await crypto.subtle.generateKey(
    { name: 'X25519' },
    true,
    ['deriveBits'],
  )
  return {
    publicKey: await crypto.subtle.exportKey('jwk', pair.publicKey),
    privateKey: await crypto.subtle.exportKey('jwk', pair.privateKey),
  }
}

export async function wrapIdentityPrivateKey(
  privateKey: PrivateIdentityJwk,
  mekBytes: Uint8Array<ArrayBuffer>,
): Promise<string> {
  return aesGcmEncrypt(new TextEncoder().encode(JSON.stringify(privateKey)), mekBytes)
}

export async function unwrapIdentityPrivateKey(
  wrappedPrivateKey: string,
  mekBytes: Uint8Array<ArrayBuffer>,
): Promise<PrivateIdentityJwk> {
  const raw = await aesGcmDecrypt(wrappedPrivateKey, mekBytes)
  const parsed: unknown = JSON.parse(new TextDecoder().decode(raw))
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Identity key payload is invalid')
  }
  const candidate = parsed as PrivateIdentityJwk
  if (candidate.crv !== 'X25519' || typeof candidate.d !== 'string') {
    throw new Error('Identity key payload is invalid')
  }
  return candidate
}

export function generateWdek(): Uint8Array<ArrayBuffer> {
  return crypto.getRandomValues(new Uint8Array(32))
}

export function encodeWdek(wdek: Uint8Array<ArrayBuffer>): string {
  return bytesToBase64(wdek)
}

export function decodeWdek(value: string): Uint8Array<ArrayBuffer> {
  const bytes = parseKeyToBytes(value)
  if (bytes.length !== 32) throw new Error('Workspace key has invalid length')
  return bytes
}

export function workspaceKeyEnvelopeAad(input: {
  workspaceId: string
  workspaceKeyId: string
  epoch: number
  recipientUserId: string
  recipientKeyId: string
}): string {
  return `kylrix-workspace-key-envelope:v1:${input.workspaceId}:${input.workspaceKeyId}:${input.epoch}:${input.recipientUserId}:${input.recipientKeyId}`
}

export function workspaceObjectAad(input: {
  workspaceId: string
  objectId: string
  workspaceKeyId: string
  epoch: number
}): string {
  return `kylrix-workspace-object:v1:${input.workspaceId}:${input.objectId}:${input.workspaceKeyId}:${input.epoch}`
}

export type WorkspaceObjectKeyVersion = 1 | 2

export type WorkspaceObjectKeyMeta = {
  workspaceId: string
  workspaceKeyId: string
  epoch: number
  version: WorkspaceObjectKeyVersion
}

export type WorkspaceObjectAads = {
  dataAad: string
  dekAad: string
}

export function workspaceObjectDataAad(input: {
  workspaceId: string
  objectId: string
}): string {
  return `kylrix-workspace-object-data:v2:${input.workspaceId}:${input.objectId}`
}

export function workspaceObjectDekAad(input: {
  workspaceId: string
  objectId: string
  workspaceKeyId: string
  epoch: number
}): string {
  return `kylrix-workspace-object-dek:v2:${input.workspaceId}:${input.objectId}:${input.workspaceKeyId}:${input.epoch}`
}

export function workspaceObjectAads(input: {
  workspaceId: string
  objectId: string
  workspaceKeyId: string
  epoch: number
  version?: WorkspaceObjectKeyVersion
}): WorkspaceObjectAads {
  if (input.version === 2) {
    return {
      dataAad: workspaceObjectDataAad({
        workspaceId: input.workspaceId,
        objectId: input.objectId,
      }),
      dekAad: workspaceObjectDekAad({
        workspaceId: input.workspaceId,
        objectId: input.objectId,
        workspaceKeyId: input.workspaceKeyId,
        epoch: input.epoch,
      }),
    }
  }
  const legacy = workspaceObjectAad(input)
  return { dataAad: legacy, dekAad: legacy }
}

export function workspaceObjectAadsForMeta(
  meta: WorkspaceObjectKeyMeta,
  objectId: string,
): WorkspaceObjectAads {
  return workspaceObjectAads({
    workspaceId: meta.workspaceId,
    objectId,
    workspaceKeyId: meta.workspaceKeyId,
    epoch: meta.epoch,
    version: meta.version,
  })
}

export function workspaceObjectAadsForKey(
  resolved: {
    scheme: string
    workspaceId: string | null
    keyId?: string
    epoch?: number
  },
  objectId: string,
  version: WorkspaceObjectKeyVersion = 2,
): WorkspaceObjectAads | undefined {
  if (
    resolved.scheme !== WORKSPACE_KEY_SCHEME ||
    !resolved.workspaceId ||
    !resolved.keyId ||
    resolved.epoch === undefined
  ) {
    return undefined
  }
  return workspaceObjectAads({
    workspaceId: resolved.workspaceId,
    objectId,
    workspaceKeyId: resolved.keyId,
    epoch: resolved.epoch,
    version,
  })
}

type WrappedWorkspaceEnvelope = {
  v: number
  alg: string
  epk: JsonWebKey
  salt: string
  iv: string
  ct: string
  aad: string
}

export async function wrapWorkspaceKeyForRecipient(input: {
  wdek: Uint8Array<ArrayBuffer>
  recipientPublicKey: PublicIdentityJwk
  workspaceId: string
  workspaceKeyId: string
  epoch: number
  recipientUserId: string
  recipientKeyId: string
}): Promise<string> {
  const aad = workspaceKeyEnvelopeAad(input)
  const ephemeral = await crypto.subtle.generateKey(
    { name: 'X25519' },
    true,
    ['deriveBits'],
  )
  const recipientKey = await crypto.subtle.importKey(
    'jwk',
    input.recipientPublicKey,
    { name: 'X25519' },
    false,
    [],
  )
  const shared = await crypto.subtle.deriveBits(
    { name: 'X25519', public: recipientKey },
    ephemeral.privateKey,
    256,
  )
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const hkdf = await crypto.subtle.importKey('raw', shared, 'HKDF', false, ['deriveKey'])
  const aesKey = await crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt, info: HKDF_INFO },
    hkdf,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt'],
  )
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(aad) },
      aesKey,
      input.wdek,
    ),
  )
  const epk = await crypto.subtle.exportKey('jwk', ephemeral.publicKey)
  const payload: WrappedWorkspaceEnvelope = {
    v: 1,
    alg: ENVELOPE_ALGORITHM,
    epk,
    salt: bytesToBase64(salt),
    iv: bytesToBase64(iv),
    ct: bytesToBase64(ciphertext),
    aad,
  }
  return JSON.stringify(payload)
}

export async function unwrapWorkspaceKeyFromEnvelope(input: {
  wrappedEnvelope: string
  recipientPrivateKey: PrivateIdentityJwk
  workspaceId: string
  workspaceKeyId: string
  epoch: number
  recipientUserId: string
  recipientKeyId: string
}): Promise<Uint8Array<ArrayBuffer>> {
  let raw: unknown
  try {
    raw = JSON.parse(input.wrappedEnvelope)
  } catch {
    throw new Error('Workspace key envelope is invalid')
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Unsupported workspace key envelope')
  }
  const envelope = raw as Record<string, unknown>
  const { v, alg, epk, salt: saltB64, iv: ivB64, ct: ctB64, aad } = envelope
  if (
    v !== 1 ||
    alg !== ENVELOPE_ALGORITHM ||
    !epk ||
    typeof epk !== 'object' ||
    Array.isArray(epk) ||
    typeof saltB64 !== 'string' ||
    typeof ivB64 !== 'string' ||
    typeof ctB64 !== 'string' ||
    typeof aad !== 'string'
  ) {
    throw new Error('Unsupported workspace key envelope')
  }
  const expectedAad = workspaceKeyEnvelopeAad(input)
  if (aad !== expectedAad) {
    throw new Error('Workspace key envelope is bound to a different workspace or member')
  }
  const ephemeralPublicJwk = epk as JsonWebKey
  const privateKey = await crypto.subtle.importKey(
    'jwk',
    input.recipientPrivateKey,
    { name: 'X25519' },
    false,
    ['deriveBits'],
  )
  const ephemeralPublic = await crypto.subtle.importKey(
    'jwk',
    ephemeralPublicJwk,
    { name: 'X25519' },
    false,
    [],
  )
  const shared = await crypto.subtle.deriveBits(
    { name: 'X25519', public: ephemeralPublic },
    privateKey,
    256,
  )
  const salt = base64ToBytes(saltB64)
  const hkdf = await crypto.subtle.importKey('raw', shared, 'HKDF', false, ['deriveKey'])
  const aesKey = await crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt, info: HKDF_INFO },
    hkdf,
    { name: 'AES-GCM', length: 256 },
    false,
    ['decrypt'],
  )
  try {
    const plaintext = await crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: base64ToBytes(ivB64),
        additionalData: new TextEncoder().encode(expectedAad),
      },
      aesKey,
      toArrayBuffer(base64ToBytes(ctB64)),
    )
    const bytes = new Uint8Array(plaintext)
    if (bytes.length !== 32) throw new Error('Workspace key has invalid length')
    return bytes
  } catch {
    throw new Error('Could not unlock the workspace key with this identity key')
  }
}

export function workspaceKeyMetadataPatch(input: {
  scheme: string
  workspaceId: string | null
  keyId?: string
  epoch?: number
}): Record<string, unknown> {
  if (
    input.scheme !== WORKSPACE_KEY_SCHEME ||
    !input.workspaceId ||
    !input.keyId ||
    typeof input.epoch !== 'number'
  ) {
    return {}
  }
  return {
    keyScheme: WORKSPACE_KEY_SCHEME,
    keyWorkspaceId: input.workspaceId,
    keyId: input.keyId,
    keyEpoch: input.epoch,
    keyAadVersion: 2,
  }
}

export function parseWorkspaceObjectKeyMeta(
  metadata: string | null | undefined,
): WorkspaceObjectKeyMeta | null {
  if (!metadata) return null
  try {
    const parsed = JSON.parse(metadata) as Record<string, unknown>
    if (parsed.keyScheme !== WORKSPACE_KEY_SCHEME) return null
    if (typeof parsed.keyWorkspaceId !== 'string' || !parsed.keyWorkspaceId) return null
    if (typeof parsed.keyId !== 'string' || !parsed.keyId) return null
    if (typeof parsed.keyEpoch !== 'number' || !Number.isFinite(parsed.keyEpoch)) return null
    return {
      workspaceId: parsed.keyWorkspaceId,
      workspaceKeyId: parsed.keyId,
      epoch: parsed.keyEpoch,
      version: parsed.keyAadVersion === 2 ? 2 : 1,
    }
  } catch {
    return null
  }
}
