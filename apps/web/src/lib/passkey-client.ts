import { startAuthentication, startRegistration } from '@simplewebauthn/browser'
import {
  parsePasskeyMeta,
  resolvePasskeyRpId,
  transportsForPasskeyEntry
  
  
} from './passkey-webauthn-options'
import type {PasskeyKeychainRowLike, PasskeyTransport} from './passkey-webauthn-options';
import {
  arrayBufferToBase64,
  bufferToBase64Url,
  isWebAuthnSupported,
} from './webauthn-utils'
import { unwrapMekWithPasskeySeed, wrapMekWithPasskeySeed } from './vault-crypto'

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

type ResolvedPasskeyEntry = {
  credentialId: string
  wrappedKey: string
  transports: PasskeyTransport[]
  authPasskey: boolean
  rpId: string | null
  prf: boolean
}

const PRF_SALT = new TextEncoder().encode('kylrix-unified-salt-v1')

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
  const prf = typeof entry.prf === 'boolean' ? entry.prf : parsed.prf
  if (!prf) return null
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
    prf,
  }
}

export async function unlockMekWithPasskey(input: {
  entries: ReadonlyArray<PasskeyUnlockEntry>
  signal?: AbortSignal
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
    extensions: {
      prf: {
        eval: {
          first: PRF_SALT,
        },
      },
    },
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
  const prfResult = normalizeByteResult(extensionResults?.prf?.results?.first)
  if (!prfResult) {
    return {
      ok: false,
      reason: 'failed',
      error:
        'This passkey cannot unlock your vault because it did not provide a PRF result. Use your master password instead.',
    }
  }

  const mek = await unwrapMekWithPasskeySeed(prfResult, matchingEntry.wrappedKey)
  if (!mek) {
    return {
      ok: false,
      reason: 'failed',
      error:
        'This passkey did not unwrap your vault key. Use your master password, or add a new passkey from an unlocked vault.',
    }
  }

  return { ok: true, mek, credentialId: matchingEntry.credentialId }
}

export async function performPasskeyRegistration(input: {
  userId: string
  name: string
  mek: Uint8Array<ArrayBuffer>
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
    extensions: {
      prf: {
        eval: {
          first: PRF_SALT,
        },
      },
    },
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
  if (!prfResult) {
    throw new Error(
      'This passkey cannot unlock your vault because it does not support the PRF extension. Try a built-in device passkey in a current browser, or keep using your master password.',
    )
  }

  const wrappedKey = await wrapMekWithPasskeySeed(prfResult, input.mek)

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
    prfEnabled: true,
    rpId,
    credentialId: response.id,
    transports,
  }
}
