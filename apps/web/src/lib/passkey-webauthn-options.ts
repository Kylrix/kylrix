export const PASSKEY_TRANSPORTS = ['internal', 'usb', 'nfc', 'ble', 'hybrid'] as const
export type PasskeyTransport = (typeof PASSKEY_TRANSPORTS)[number]

export type ParsedPasskeyMeta = {
  credentialId: string | null
  publicKey: string | null
  counter: number
  transports: string[]
  authPasskey: boolean
  rpId: string | null
  prf: boolean
  name: string | null
  created: string | null
  deviceType: string | null
  backedUp: boolean | null
  aaguid: string | null
}

export type PasskeyKeychainRowLike = {
  account?: unknown
  params?: unknown
  nonce?: unknown
  metadata?: unknown
  createdAt?: unknown
}

export type PasskeySummary = {
  credentialId: string
  keychainId: string | null
  betterAuthId: string | null
  name: string | null
  transports: string[]
  authPasskey: boolean
  hasVaultKey: boolean
  hasLogin: boolean
  rpId: string | null
  prf: boolean
  counter: number
  deviceType: string | null
  backedUp: boolean | null
  aaguid: string | null
  createdAt: string | null
}

type JsonRecord = Record<string, unknown>

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function parseJsonRecord(value: unknown): JsonRecord | null {
  if (typeof value === 'string') {
    const trimmed = value.trim()
    if (!trimmed) return null
    try {
      const parsed: unknown = JSON.parse(trimmed)
      return isRecord(parsed) ? parsed : null
    } catch {
      return null
    }
  }
  return isRecord(value) ? value : null
}

function firstString(...values: unknown[]): string | null {
  for (const value of values) {
    if (typeof value === 'string' && value.trim()) return value.trim()
  }
  return null
}

function parseTransportsSource(source: JsonRecord | null): string[] | null {
  const value = source?.transports
  if (Array.isArray(value)) {
    return value
      .filter((item): item is string => typeof item === 'string')
      .map((item) => item.trim())
      .filter(Boolean)
  }
  if (typeof value === 'string') {
    return value
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean)
  }
  return null
}

function toIsoString(value: unknown): string | null {
  if (typeof value === 'string' && value.trim()) return value.trim()
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value.toISOString()
  return null
}

export function parsePasskeyMeta(row: PasskeyKeychainRowLike): ParsedPasskeyMeta {
  const meta = parseJsonRecord(row.metadata)
  const params = parseJsonRecord(meta?.params ?? row.params ?? row.nonce ?? null)

  const pick = (key: string): unknown => meta?.[key] ?? params?.[key]

  const accountFallback =
    typeof row.account === 'string' &&
    row.account.trim() &&
    row.account !== 'passkey' &&
    row.account !== 'masterpass'
      ? row.account.trim()
      : null

  const rawCounter = Number(pick('counter') ?? 0)
  const counter = Number.isFinite(rawCounter) && rawCounter > 0 ? Math.trunc(rawCounter) : 0

  const authRaw =
    meta && 'authPasskey' in meta
      ? meta.authPasskey
      : params && 'authPasskey' in params
        ? params.authPasskey
        : undefined
  const authPasskey =
    authRaw === undefined ? true : authRaw !== false && authRaw !== 'false' && authRaw !== 0

  const backedUpRaw = pick('backedUp')
  const backedUp =
    typeof backedUpRaw === 'boolean'
      ? backedUpRaw
      : backedUpRaw === 'true'
        ? true
        : backedUpRaw === 'false'
          ? false
          : null

  return {
    credentialId:
      firstString(meta?.credentialId, params?.credentialId) ?? accountFallback,
    publicKey: firstString(meta?.publicKey, params?.publicKey),
    counter,
    transports: parseTransportsSource(meta) ?? parseTransportsSource(params) ?? [],
    authPasskey,
    rpId: firstString(meta?.rpId, params?.rpId),
    prf: Boolean(meta?.prf ?? params?.prf),
    name: firstString(meta?.name, params?.name),
    created:
      firstString(meta?.created, params?.created, meta?.createdAt, params?.createdAt) ??
      toIsoString(row.createdAt),
    deviceType: firstString(meta?.deviceType, params?.deviceType),
    backedUp,
    aaguid: firstString(meta?.aaguid, params?.aaguid),
  }
}

const TRUSTED_PARENT_HOSTS: Record<string, string> = {
  'kylrix.tech': 'kylrix.tech',
  'www.kylrix.tech': 'kylrix.tech',
  'kylrix.space': 'kylrix.space',
  'www.kylrix.space': 'kylrix.space',
}

export function resolvePasskeyRpId(hostname: string): string {
  const normalized = hostname.trim().toLowerCase().replace(/\.$/, '')
  if (!normalized) return 'localhost'
  if (normalized === 'localhost' || normalized === '127.0.0.1') return normalized
  // Only the exact known hosts may share a parent RP ID. Arbitrary subdomains
  // of a parent domain are separate trust boundaries.
  return TRUSTED_PARENT_HOSTS[normalized] ?? normalized
}

export function isLocalPasskeyHostname(hostname: string): boolean {
  const normalized = hostname.trim().toLowerCase().replace(/\.$/, '')
  return normalized === 'localhost' || normalized === '127.0.0.1'
}

export function passkeyMatchesHostname(
  rpId: string | null | undefined,
  hostname: string,
): boolean {
  if (!rpId) return true
  const rp = rpId.trim().toLowerCase()
  const host = hostname.trim().toLowerCase().replace(/\.$/, '')
  if (!host) return false
  if (isLocalPasskeyHostname(host)) return rp === 'localhost' || rp === '127.0.0.1'
  if (rp === 'kylrix.tech') return host === 'kylrix.tech' || host === 'www.kylrix.tech'
  if (rp === 'kylrix.space') return host === 'kylrix.space' || host === 'www.kylrix.space'
  return rp === host
}

const ALLOWED_TRANSPORTS = new Set<string>(PASSKEY_TRANSPORTS)

export function transportsForPasskeyEntry(
  entry:
    | {
        transports?: unknown
        metadata?: unknown
        params?: unknown
        nonce?: unknown
        account?: unknown
      }
    | null
    | undefined,
): PasskeyTransport[] {
  let raw: unknown = entry?.transports
  if (
    raw === undefined &&
    (entry?.metadata !== undefined || entry?.params !== undefined || entry?.nonce !== undefined)
  ) {
    const meta = parseJsonRecord(entry.metadata)
    const params = parseJsonRecord(meta?.params ?? entry.params ?? entry.nonce ?? null)
    raw = meta?.transports ?? params?.transports
  }

  let list: string[] = []
  if (Array.isArray(raw)) {
    list = raw
      .filter((item): item is string => typeof item === 'string')
      .map((item) => item.trim().toLowerCase())
      .filter(Boolean)
  } else if (typeof raw === 'string') {
    list = raw
      .split(',')
      .map((item) => item.trim().toLowerCase())
      .filter(Boolean)
  }

  const filtered = list.filter((item): item is PasskeyTransport => ALLOWED_TRANSPORTS.has(item))
  return filtered.length > 0 ? filtered : ['internal']
}

export function passkeyDeviceKind(transports: readonly string[]): string {
  const normalized = transports.map((item) => item.toLowerCase())
  if (normalized.includes('internal') || normalized.includes('hybrid')) return 'This device'
  if (normalized.some((item) => item === 'usb' || item === 'nfc' || item === 'ble')) {
    return 'Security key'
  }
  return 'Passkey'
}

export function passkeyUseLabels(entry: {
  authPasskey?: boolean
  hasVaultKey?: boolean
  hasLogin?: boolean
}): string[] {
  const hasLogin = entry.hasLogin ?? Boolean(entry.authPasskey)
  const hasVaultKey = entry.hasVaultKey ?? true
  const labels: string[] = []
  if (hasLogin) labels.push('Sign in')
  if (hasVaultKey) labels.push('Unlock')
  return labels
}
