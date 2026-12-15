import { authClient } from './auth-client'
import {
  ACTIVE_ACCOUNT_ID_KEY,
  ACCOUNT_TRANSITION_MARKER_KEY,
  KNOWN_ACCOUNTS_KEY,
} from './account-storage-keys'
import { purgeLocalAccountData } from './offline/store'

export type KnownAccount = {
  id: string
  email: string
  name?: string | null
  image?: string | null
}

export type DeviceAccountUser = {
  id: string
  name?: string | null
  email?: string | null
  image?: string | null
}

export type DeviceAccountSession = {
  session: {
    id: string
    token: string
    userId: string
    expiresAt?: string | Date
  }
  user: DeviceAccountUser
}

type MultiSessionApi = {
  listDeviceSessions?: () => Promise<unknown>
  setActive?: (input: { sessionToken: string }) => Promise<unknown>
  revoke?: (input: { sessionToken: string }) => Promise<unknown>
}

function getMultiSessionApi(): MultiSessionApi | null {
  const api = (authClient as unknown as { multiSession?: MultiSessionApi }).multiSession
  return api ?? null
}

function readResultError(res: unknown): string | null {
  if (!res || typeof res !== 'object') return null
  const error = (res as { error?: unknown }).error
  if (!error) return null
  if (typeof error === 'string') return error
  if (typeof error === 'object') {
    const record = error as { message?: unknown; statusText?: unknown }
    if (typeof record.message === 'string' && record.message) return record.message
    if (typeof record.statusText === 'string' && record.statusText) return record.statusText
  }
  return 'Request failed'
}

function unwrapData(res: unknown): unknown {
  if (res && typeof res === 'object' && 'data' in res) {
    return (res as { data?: unknown }).data
  }
  return res
}

export function readKnownAccounts(): KnownAccount[] {
  if (typeof window === 'undefined') return []
  try {
    const raw = window.localStorage.getItem(KNOWN_ACCOUNTS_KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed
      .map((entry) => {
        if (!entry || typeof entry !== 'object') return null
        const record = entry as Record<string, unknown>
        const id = typeof record.id === 'string' ? record.id.trim() : ''
        const email = typeof record.email === 'string' ? record.email.trim() : ''
        if (!id && !email) return null
        return {
          id: id || email.toLowerCase(),
          email,
          name: typeof record.name === 'string' ? record.name : null,
          image: typeof record.image === 'string' ? record.image : null,
        } satisfies KnownAccount
      })
      .filter((entry): entry is KnownAccount => Boolean(entry))
      .slice(0, 10)
  } catch {
    return []
  }
}

function writeKnownAccounts(accounts: KnownAccount[]): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(KNOWN_ACCOUNTS_KEY, JSON.stringify(accounts.slice(0, 10)))
  } catch {
    /* storage unavailable */
  }
}

export function rememberKnownAccount(
  user: {
    id?: string | null
    email?: string | null
    name?: string | null
    image?: string | null
  },
  options: { setActive?: boolean } = {},
): void {
  if (typeof window === 'undefined') return
  const id = (user.id || '').trim()
  const email = (user.email || '').trim()
  if (!id && !email) return
  const normalizedEmail = email.toLowerCase()
  const next: KnownAccount = {
    id: id || normalizedEmail,
    email,
    name: user.name ?? null,
    image: user.image ?? null,
  }
  const existing = readKnownAccounts().filter((account) => {
    if (id && account.id === id) return false
    if (normalizedEmail && account.email.toLowerCase() === normalizedEmail) return false
    return true
  })
  writeKnownAccounts([next, ...existing].slice(0, 10))
  if (options.setActive !== false && id) {
    try {
      window.localStorage.setItem(ACTIVE_ACCOUNT_ID_KEY, id)
    } catch {
      /* storage unavailable */
    }
  }
}

export function forgetKnownAccount(account: { id?: string | null; email?: string | null }): void {
  if (typeof window === 'undefined') return
  const id = (account.id || '').trim()
  const email = (account.email || '').trim().toLowerCase()
  const remaining = readKnownAccounts().filter((entry) => {
    if (id && entry.id === id) return false
    if (email && entry.email.toLowerCase() === email) return false
    return true
  })
  writeKnownAccounts(remaining)
  try {
    if (id && window.localStorage.getItem(ACTIVE_ACCOUNT_ID_KEY) === id) {
      window.localStorage.removeItem(ACTIVE_ACCOUNT_ID_KEY)
    }
  } catch {
    /* storage unavailable */
  }
}

export function getActiveAccountId(): string | null {
  if (typeof window === 'undefined') return null
  try {
    return window.localStorage.getItem(ACTIVE_ACCOUNT_ID_KEY)
  } catch {
    return null
  }
}

export function markAccountTransitionPending(fromUserId?: string | null): string | null {
  if (typeof window === 'undefined') return null
  const from = (fromUserId || getActiveAccountId() || '').trim()
  if (!from) return null
  try {
    window.localStorage.setItem(ACCOUNT_TRANSITION_MARKER_KEY, from)
    return from
  } catch {
    return null
  }
}

export function getPendingAccountTransition(): string | null {
  if (typeof window === 'undefined') return null
  try {
    return window.localStorage.getItem(ACCOUNT_TRANSITION_MARKER_KEY)
  } catch {
    return null
  }
}

export function clearAccountTransitionPending(): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.removeItem(ACCOUNT_TRANSITION_MARKER_KEY)
  } catch {
    /* storage unavailable */
  }
}

function normalizeDeviceSession(value: unknown): DeviceAccountSession | null {
  if (!value || typeof value !== 'object') return null
  const record = value as Record<string, unknown>
  const sessionRaw = record.session
  const userRaw = record.user
  if (!sessionRaw || typeof sessionRaw !== 'object' || !userRaw || typeof userRaw !== 'object') {
    return null
  }
  const session = sessionRaw as Record<string, unknown>
  const user = userRaw as Record<string, unknown>
  const token = typeof session.token === 'string' ? session.token : ''
  const id = typeof session.id === 'string' ? session.id : ''
  const userId = typeof session.userId === 'string' ? session.userId : ''
  const userRecordId = typeof user.id === 'string' ? user.id : ''
  if (!token || !id || !(userId || userRecordId)) return null
  return {
    session: {
      id,
      token,
      userId: userId || userRecordId,
      expiresAt:
        typeof session.expiresAt === 'string' || session.expiresAt instanceof Date
          ? session.expiresAt
          : undefined,
    },
    user: {
      id: userRecordId || userId,
      name: typeof user.name === 'string' ? user.name : null,
      email: typeof user.email === 'string' ? user.email : null,
      image: typeof user.image === 'string' ? user.image : null,
    },
  }
}

export async function listDeviceAccounts(): Promise<DeviceAccountSession[]> {
  const api = getMultiSessionApi()
  if (!api?.listDeviceSessions) return []
  try {
    const res = await api.listDeviceSessions()
    if (readResultError(res)) return []
    const data = unwrapData(res)
    if (!Array.isArray(data)) return []
    return data
      .map(normalizeDeviceSession)
      .filter((entry): entry is DeviceAccountSession => Boolean(entry))
      .map((entry) => {
        if (entry.user.email || entry.user.id) {
          rememberKnownAccount(entry.user, { setActive: false })
        }
        return entry
      })
  } catch {
    return []
  }
}

export async function setActiveAccountSession(
  sessionToken: string,
): Promise<{ ok: boolean; error?: string }> {
  const api = getMultiSessionApi()
  if (!api?.setActive) return { ok: false, error: 'Account switching is not available.' }
  try {
    const res = await api.setActive({ sessionToken })
    const error = readResultError(res)
    if (error) return { ok: false, error }
    const data = unwrapData(res) as { user?: DeviceAccountUser } | null
    if (data?.user) {
      rememberKnownAccount(data.user)
    }
    return { ok: true }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : 'Could not switch account.' }
  }
}

export async function revokeDeviceAccount(sessionToken: string): Promise<{ ok: boolean; error?: string }> {
  const api = getMultiSessionApi()
  if (!api?.revoke) return { ok: false, error: 'Account revocation is not available.' }
  try {
    const res = await api.revoke({ sessionToken })
    const error = readResultError(res)
    if (error) return { ok: false, error }
    return { ok: true }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : 'Could not revoke session.' }
  }
}

export async function reloadAfterAccountChange(targetPath?: string): Promise<void> {
  await purgeLocalAccountData()
  if (targetPath) {
    window.location.assign(targetPath)
    return
  }
  window.location.reload()
}

export async function signOutAndReset(): Promise<void> {
  try {
    await authClient.signOut()
  } catch {
    /* proceed with local cleanup even if network sign-out fails */
  }
  try {
    window.localStorage.removeItem(ACTIVE_ACCOUNT_ID_KEY)
  } catch {
    /* storage unavailable */
  }
  try {
    window.dispatchEvent(new Event('kylrix:auth:logout'))
  } catch {
    /* window unavailable */
  }
  await purgeLocalAccountData()
  if (typeof window !== 'undefined') {
    window.location.assign('/')
  }
}
