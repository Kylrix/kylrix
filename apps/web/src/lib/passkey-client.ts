import { startAuthentication, startRegistration } from '@simplewebauthn/browser'
import {
  parsePasskeyMeta,
  resolvePasskeyRpId,
  transportsForPasskeyEntry
  
  
} from './passkey-webauthn-options'
import type {PasskeyKeychainRowLike, PasskeyTransport} from './passkey-webauthn-options';
import {
  arrayBufferToBase64,
  base64ToArrayBuffer,
  bufferToBase64Url,
  isWebAuthnSupported,
} from './webauthn-utils'
import { unwrapMekWithPasskeySeed, wrapMekWithPasskeySeed } from './vault-crypto'
import { readCache, writeCache } from './offline/store'

export type PasskeyUnlockEntry = PasskeyKeychainRowLike & {
  id?: string
  type?: string
  wrappedKey?: string | null
  salt?: string | null
  isPending?: boolean
  credentialId?: string | null
  transports?: unknown
  rpId?: string | null
  prf?: boolean
  authPasskey?: boolean
}

export type UnlockMekWithPasskeyResult =
  | { ok: true; mek: Uint8Array<ArrayBuffer>; credentialId: string }
  | { ok: false; reason: 'cancelled' | 'no-passkeys' | 'failed'; error?: string }

export type PasskeyRegistrationResult = {
  registrationResponse: Record<string, unknown>
  expectedChallenge: string
  wrappedKey: string
  prfEnabled: boolean
  rpId: string
  credentialId: string
  transports: string[]
}

type CachedPasskeySeed = {
  name: string
  seed: string
  updatedAt: string
}

const PRF_SALT = new TextEncoder().encode('kylrix-unified-salt-v1')

function seedCacheKey(userId: string): string {
  return `passkey:seeds:${userId}`
}

export async function getCachedPasskeySeed(
  userId: string,
  credentialId: string,
): Promise<string | null> {
  if (!userId || !credentialId) return null
  const items = await readCache<CachedPasskeySeed>(seedCacheKey(userId))
  const hit = items.find((item) => item.name === credentialId)
  return typeof hit?.seed === 'string' && hit.seed.trim() ? hit.seed : null
}

export async function cachePasskeySeed(
  userId: string,
  credentialId: string,
  seedBase64: string,
): Promise<void> {
  if (!userId || !credentialId || !seedBase64) return
  const key = seedCacheKey(userId)
  const items = await readCache<CachedPasskeySeed>(key)
  const next = items.filter((item) => item.name !== credentialId)
  next.push({ name: credentialId, seed: seedBase64, updatedAt: new Date().toISOString() })
  await writeCache(key, next)
}

export async function removeCachedPasskeySeed(
  userId: string,
  credentialId: string,
): Promise<void> {
  if (!userId || !credentialId) return
  const key = seedCacheKey(userId)
  const items = await readCache<CachedPasskeySeed>(key)
  const next = items.filter((item) => item.name !== credentialId)
  if (next.length !== items.length) await writeCache(key, next)
}

export async function clearCachedPasskeySeeds(userId: string): Promise<void> {
  if (!userId) return
  await writeCache(seedCacheKey(userId), [])
}

function normalizeByteResult(value: unknown): Uint8Array<ArrayBuffer> | null {
  if (!value) return null
  if (value instanceof ArrayBuffer) {
    if (value.byteLength === 0) return null
    const copy = new Uint8Array(value.byteLength)
    copy.set(new Uint8Array(value))
    return copy
  }
  if (ArrayBuffer.isView(value)) {
    if (value.byteLength === 0) return null
    const copy = new Uint8Array(value.byteLength)
    copy.set(new Uint8Array(value.buffer, value.byteOffset, value.byteLength))
    return copy
  }
  return null
}

async function deriveLocalPasskeySeed(
  credentialId: string,
  userId: string,
): Promise<Uint8Array<ArrayBuffer>> {
  const data = new TextEncoder().encode(credentialId + userId)
  return new Uint8Array(await crypto.subtle.digest('SHA-256', data))
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined
  return new Promise<T | null>((resolve) => {
    timer = setTimeout(() => resolve(null), ms)
    promise
      .then((value) => resolve(value))
      .catch(() => resolve(null))
      .finally(() => {
        if (timer) clearTimeout(timer)
      })
  })
}

function raceWithAbort<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return promise
  if (signal.aborted) {
    return Promise.reject(new DOMException('Aborted due to method switch', 'AbortError'))
  }
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => {
      reject(new DOMException('Aborted due to method switch', 'AbortError'))
    }
    signal.addEventListener('abort', onAbort, { once: true })
    promise.then(
      (value) => {
        signal.removeEventListener('abort', onAbort)
        resolve(value)
      },
      (error: unknown) => {
        signal.removeEventListener('abort', onAbort)
        reject(error)
      },
    )
  })
}

type ResolvedPasskeyEntry = {
  credentialId: string
  wrappedKey: string
  transports: PasskeyTransport[]
  authPasskey: boolean
  rpId: string | null
  prf: boolean
}

function resolveEntry(entry: PasskeyUnlockEntry): ResolvedPasskeyEntry | null {
  if (entry.type !== undefined && entry.type !== 'passkey') return null
  const parsed = parsePasskeyMeta({
    account: entry.account,
    params: entry.params ?? entry.salt ?? null,
    nonce: entry.salt ?? null,
    metadata: entry.metadata,
    createdAt: entry.createdAt,
  })
  const credentialId =
    typeof entry.credentialId === 'string' && entry.credentialId.trim()
      ? entry.credentialId.trim()
      : parsed.credentialId
  if (!credentialId) return null
  const rawTransports = entry.transports ?? parsed.transports
  const transports = transportsForPasskeyEntry({ transports: rawTransports })
  const wrappedKey = typeof entry.wrappedKey === 'string' ? entry.wrappedKey.trim() : ''
  if (!wrappedKey) return null
  return {
    credentialId,
    wrappedKey,
    transports,
    authPasskey: typeof entry.authPasskey === 'boolean' ? entry.authPasskey : parsed.authPasskey,
    rpId: typeof entry.rpId === 'string' && entry.rpId.trim() ? entry.rpId.trim() : parsed.rpId,
    prf: typeof entry.prf === 'boolean' ? entry.prf : parsed.prf,
  }
}

export async function unlockMekWithPasskey(input: {
  userId: string
  entries: ReadonlyArray<PasskeyUnlockEntry>
  signal?: AbortSignal
  fetchFallbackSeed: (credentialId: string) => Promise<string | null>
}): Promise<UnlockMekWithPasskeyResult> {
  if (typeof window === 'undefined') {
    return { ok: false, reason: 'failed', error: 'Passkeys are only available in the browser.' }
  }
  const resolvedEntries = input.entries
    .map((entry) => resolveEntry(entry))
    .filter((entry): entry is ResolvedPasskeyEntry => Boolean(entry))
  if (resolvedEntries.length === 0) return { ok: false, reason: 'no-passkeys' }

  const challenge = crypto.getRandomValues(new Uint8Array(32))
  const challengeBase64 = bufferToBase64Url(challenge.buffer)
  const rpId = resolvePasskeyRpId(window.location.hostname)

  const wantsPrf = resolvedEntries.some((entry) => entry.authPasskey || entry.prf)
  const authOptions: Record<string, unknown> = {
    challenge: challengeBase64,
    rpId,
    allowCredentials: resolvedEntries.map((entry) => ({
      id: entry.credentialId,
      type: 'public-key' as const,
      transports: entry.transports,
    })),
    userVerification: 'preferred',
    timeout: 60000,
  }
  if (wantsPrf) {
    authOptions.extensions = {
      prf: {
        eval: {
          first: PRF_SALT,
        },
      },
    }
  }

  if (input.signal?.aborted) return { ok: false, reason: 'cancelled' }

  let authResp: Awaited<ReturnType<typeof startAuthentication>>
  try {
    const ceremony = startAuthentication({
      optionsJSON: authOptions,
    } as unknown as Parameters<typeof startAuthentication>[0])
    authResp = await raceWithAbort(ceremony, input.signal)
  } catch (caught) {
    const error = caught as { name?: string; message?: string }
    if (
      input.signal?.aborted ||
      error.name === 'AbortError' ||
      error.name === 'NotAllowedError'
    ) {
      return { ok: false, reason: 'cancelled' }
    }
    return {
      ok: false,
      reason: 'failed',
      error: error.message || 'Passkey verification failed',
    }
  }

  const responseId = typeof authResp.id === 'string' ? authResp.id : ''
  const matchingEntry = resolvedEntries.find((entry) => entry.credentialId === responseId)
  if (!matchingEntry) {
    return { ok: false, reason: 'failed', error: 'Authenticated with an unregistered passkey.' }
  }

  const extensionResults = (
    authResp as unknown as {
      clientExtensionResults?: { prf?: { results?: { first?: unknown } } }
    }
  ).clientExtensionResults
  const seedCandidates: Array<{ seed: Uint8Array<ArrayBuffer>; fromServer?: boolean; raw?: string }> =
    []

  if (matchingEntry.prf) {
    const prfResult = normalizeByteResult(extensionResults?.prf?.results?.first)
    if (prfResult) seedCandidates.push({ seed: prfResult })
  }

  const cachedSeed = await getCachedPasskeySeed(input.userId, matchingEntry.credentialId).catch(
    () => null,
  )
  if (cachedSeed) {
    try {
      const cachedBytes = normalizeByteResult(base64ToArrayBuffer(cachedSeed))
      if (cachedBytes) seedCandidates.push({ seed: cachedBytes })
    } catch {
      /* ignore malformed cached seed */
    }
  }

  seedCandidates.push({
    seed: await deriveLocalPasskeySeed(matchingEntry.credentialId, input.userId),
  })

  let mek: Uint8Array<ArrayBuffer> | null = null
  for (const candidate of seedCandidates) {
    mek = await unwrapMekWithPasskeySeed(candidate.seed, matchingEntry.wrappedKey)
    if (mek) break
  }

  if (!mek) {
    const fallbackSeed = await withTimeout(
      input.fetchFallbackSeed(matchingEntry.credentialId).catch(() => null),
      4000,
    )
    if (fallbackSeed) {
      try {
        const fallbackBytes = normalizeByteResult(base64ToArrayBuffer(fallbackSeed))
        if (fallbackBytes) {
          const unwrapped = await unwrapMekWithPasskeySeed(fallbackBytes, matchingEntry.wrappedKey)
          if (unwrapped) {
            mek = unwrapped
            await cachePasskeySeed(
              input.userId,
              matchingEntry.credentialId,
              fallbackSeed,
            ).catch(() => {})
          }
        }
      } catch {
        /* invalid server seed */
      }
    }
  }

  if (!mek) {
    return {
      ok: false,
      reason: 'failed',
      error: 'Passkey unlock failed: could not unwrap vault key',
    }
  }

  return { ok: true, mek, credentialId: matchingEntry.credentialId }
}

export async function performPasskeyRegistration(input: {
  userId: string
  name: string
  useForLogin: boolean
  mek: Uint8Array<ArrayBuffer>
  fetchFallbackSeed: (credentialId: string) => Promise<string | null>
}): Promise<PasskeyRegistrationResult> {
  if (typeof window === 'undefined' || !isWebAuthnSupported()) {
    throw new Error('Passkeys are not supported in this browser.')
  }

  const challenge = crypto.getRandomValues(new Uint8Array(32))
  const challengeBase64 = bufferToBase64Url(challenge.buffer)
  const rpId = resolvePasskeyRpId(window.location.hostname)
  const userIdBytes = new TextEncoder().encode(input.userId)

  const registrationOptions: Record<string, unknown> = {
    challenge: challengeBase64,
    rp: {
      name: 'Kylrix',
      id: rpId,
    },
    user: {
      id: arrayBufferToBase64(userIdBytes.buffer),
      name: input.userId,
      displayName: input.userId,
    },
    pubKeyCredParams: [
      { alg: -7, type: 'public-key' },
      { alg: -257, type: 'public-key' },
    ],
    authenticatorSelection: {
      authenticatorAttachment: 'platform',
      residentKey: 'required',
      userVerification: 'preferred',
    },
    timeout: 60000,
    attestation: 'none',
  }
  if (input.useForLogin) {
    registrationOptions.extensions = {
      prf: {},
    }
  }

  const regResp = await startRegistration({
    optionsJSON: registrationOptions,
  } as unknown as Parameters<typeof startRegistration>[0])

  const extensionResults = (
    regResp as unknown as {
      clientExtensionResults?: { prf?: { enabled?: boolean; results?: { first?: unknown } } }
    }
  ).clientExtensionResults
  const prfResult = normalizeByteResult(extensionResults?.prf?.results?.first)
  const prfEnabled = Boolean(input.useForLogin && extensionResults?.prf?.enabled && prfResult)

  const fallbackSeed = await input.fetchFallbackSeed(regResp.id).catch(() => null)
  if (fallbackSeed) {
    await cachePasskeySeed(input.userId, regResp.id, fallbackSeed).catch(() => {})
  }

  let kwrapSeed: Uint8Array<ArrayBuffer>
  if (input.useForLogin && extensionResults?.prf?.enabled && prfResult) {
    kwrapSeed = prfResult
  } else {
    let decodedFallback: Uint8Array<ArrayBuffer> | null = null
    if (fallbackSeed) {
      try {
        decodedFallback = normalizeByteResult(base64ToArrayBuffer(fallbackSeed))
      } catch {
        decodedFallback = null
      }
    }
    kwrapSeed =
      decodedFallback ?? (await deriveLocalPasskeySeed(regResp.id, input.userId))
  }

  const wrappedKey = await wrapMekWithPasskeySeed(kwrapSeed, input.mek)

  const response = regResp as unknown as {
    id: string
    response?: { transports?: unknown }
  }
  const transports = Array.isArray(response.response?.transports)
    ? response.response.transports
        .filter((item): item is string => typeof item === 'string')
        .map((item) => item.trim())
        .filter(Boolean)
    : []

  return {
    registrationResponse: regResp as unknown as Record<string, unknown>,
    expectedChallenge: challengeBase64,
    wrappedKey,
    prfEnabled,
    rpId,
    credentialId: response.id,
    transports,
  }
}
