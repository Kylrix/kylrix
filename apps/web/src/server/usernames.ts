import { ulid } from '@kylrix/protocol'
import { and, eq, isNull, or, sql } from 'drizzle-orm'
import { db } from './db/client'
import { profiles, user } from './db/schema'

const USERNAME_MIN_LENGTH = 3
const USERNAME_MAX_LENGTH = 32
const USERNAME_PATTERN = /^[a-z0-9_.]+$/

export type UsernameSeed = {
  email?: string | null
  name?: string | null
  userId?: string | null
}

type UserRow = {
  id: string
  email: string | null
  name: string | null
  username: string | null
  displayUsername: string | null
  emailVerified: boolean
}

export class UsernameClaimError extends Error {
  status: number
  code: string
  constructor(message: string, status = 400, code = 'username_error') {
    super(message)
    this.name = 'UsernameClaimError'
    this.status = status
    this.code = code
  }
}

const globalForUsernames = globalThis as unknown as {
  __kylrixUsernameSchemaReady?: Promise<void>
}

function normalizeText(raw: string): string {
  return raw
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
}

function fitBase(raw: string): string {
  return raw
    .slice(0, USERNAME_MAX_LENGTH)
    .replace(/^[._]+/, '')
    .replace(/[._]+$/, '')
}

function isValidUsername(value: string): boolean {
  return (
    value.length >= USERNAME_MIN_LENGTH &&
    value.length <= USERNAME_MAX_LENGTH &&
    USERNAME_PATTERN.test(value)
  )
}

function lettersOnly(raw: string): string {
  return normalizeText(raw).replace(/[^a-z]/g, '')
}

function sanitizeEmailLocal(raw: string): string {
  return normalizeText(raw)
    .replace(/[^a-z0-9._]/g, '')
    .replace(/\.{2,}/g, '.')
    .replace(/_{2,}/g, '_')
}

function fitWithSuffix(base: string, suffix: string): string {
  const room = Math.max(1, USERNAME_MAX_LENGTH - suffix.length)
  return fitBase(`${base.slice(0, room)}${suffix}`)
}

function fallbackBase(seed: UsernameSeed): string {
  const fromName = fitBase(lettersOnly(seed.name ?? ''))
  if (isValidUsername(fromName)) return fromName
  const idPart = normalizeText(seed.userId ?? '')
    .replace(/[^a-z0-9]/g, '')
    .slice(-8)
  return fitBase(`user${idPart}`)
}

function randomToken(length = 8): string {
  return ulid().toLowerCase().slice(0, length)
}

export function buildUsernameCandidates(seed: UsernameSeed): string[] {
  const local = (seed.email ?? '').split('@')[0]?.split('+')[0] ?? ''
  const stripped = fitBase(lettersOnly(local))
  const full = fitBase(sanitizeEmailLocal(local))
  const nameBase = fitBase(lettersOnly(seed.name ?? ''))

  const bases: string[] = []
  const addBase = (value: string) => {
    if (isValidUsername(value) && !bases.includes(value)) bases.push(value)
  }
  addBase(stripped)
  addBase(full)
  addBase(nameBase)
  if (bases.length === 0) addBase(fallbackBase(seed))
  if (bases.length === 0) bases.push('user')

  const candidates: string[] = []
  const push = (value: string) => {
    if (isValidUsername(value) && !candidates.includes(value)) candidates.push(value)
  }

  for (const base of bases) push(base)

  const trailingDigits = /^(.*?)(\d+)$/.exec(full)
  if (trailingDigits) {
    const start = Number(trailingDigits[2])
    if (Number.isSafeInteger(start)) {
      for (let offset = 1; offset <= 20; offset++) {
        push(fitWithSuffix(trailingDigits[1], String(start + offset)))
      }
    }
  }

  const primary = bases[0] ?? 'user'
  for (let suffix = 2; suffix <= 50; suffix++) {
    push(fitWithSuffix(primary, String(suffix)))
  }

  return candidates
}

async function usernameTaken(candidate: string, exceptUserId?: string | null): Promise<boolean> {
  const lowered = candidate.toLowerCase()
  const account = (
    await db
      .select({ id: user.id })
      .from(user)
      .where(sql`lower(${user.username}) = ${lowered}`)
      .limit(1)
  ).at(0)
  if (account && account.id !== exceptUserId) return true
  const profile = (
    await db
      .select({ userId: profiles.userId })
      .from(profiles)
      .where(sql`lower(${profiles.username}) = ${lowered}`)
      .limit(1)
  ).at(0)
  return Boolean(profile && profile.userId !== exceptUserId)
}

export async function pickAvailableUsername(
  seed: UsernameSeed,
  exclude?: ReadonlySet<string>,
): Promise<string> {
  const candidates = buildUsernameCandidates(seed)
  for (const candidate of candidates) {
    if (exclude?.has(candidate)) continue
    if (!(await usernameTaken(candidate, seed.userId))) return candidate
  }

  const primary = candidates[0] ?? fallbackBase(seed)
  const idPart = normalizeText(seed.userId ?? '')
    .replace(/[^a-z0-9]/g, '')
    .slice(-6)
  const token = idPart || randomToken(6)
  for (let attempt = 0; attempt < 40; attempt++) {
    const suffix = attempt === 0 ? token : `${token}${attempt}`
    const candidate = fitWithSuffix(primary, suffix)
    if (exclude?.has(candidate)) continue
    if (isValidUsername(candidate) && !(await usernameTaken(candidate, seed.userId))) {
      return candidate
    }
  }

  for (let attempt = 0; attempt < 20; attempt++) {
    const candidate = fitWithSuffix('user', randomToken(8))
    if (isValidUsername(candidate) && !(await usernameTaken(candidate, seed.userId))) {
      return candidate
    }
  }

  return fitWithSuffix('user', randomToken(12))
}

function isUniqueConstraintError(error: unknown): boolean {
  const record = error as { code?: unknown; message?: unknown; cause?: unknown } | null
  const cause =
    record?.cause instanceof Error
      ? record.cause.message
      : typeof record?.cause === 'string'
        ? record.cause
        : ''
  const text = [record?.code, record?.message, cause]
    .filter((part): part is string => typeof part === 'string')
    .join(' ')
  return /unique|sqlite_constraint/i.test(text)
}

function rawRows(result: unknown): Array<Record<string, unknown>> {
  const rows = (result as { rows?: unknown } | null)?.rows
  return Array.isArray(rows) ? (rows as Array<Record<string, unknown>>) : []
}

async function repairDuplicateUsernames(): Promise<void> {
  const duplicateResult = await db.$client.execute(
    "SELECT LOWER(TRIM(username)) AS username FROM user WHERE username IS NOT NULL AND TRIM(username) != '' GROUP BY LOWER(TRIM(username)) HAVING COUNT(*) > 1",
  )
  for (const rawRow of rawRows(duplicateResult)) {
    const duplicateUsername =
      typeof rawRow.username === 'string' ? rawRow.username.trim() : ''
    if (!duplicateUsername) continue
    const accounts = await db
      .select({
        id: user.id,
        email: user.email,
        name: user.name,
        displayUsername: user.displayUsername,
      })
      .from(user)
      .where(sql`LOWER(TRIM(${user.username})) = ${duplicateUsername}`)
      .orderBy(user.createdAt, user.id)
    for (const account of accounts.slice(1)) {
      const nextUsername = await pickAvailableUsername({
        email: account.email,
        name: account.name,
        userId: account.id,
      })
      await db
        .update(user)
        .set({
          username: nextUsername,
          displayUsername: account.displayUsername?.trim() || nextUsername,
          updatedAt: new Date(),
        })
        .where(eq(user.id, account.id))
    }
  }
}

async function migrateUsernameSchema(): Promise<void> {
  const client = db.$client
  const normalize = () =>
    client.execute(
      'UPDATE user SET username = LOWER(TRIM(username)) WHERE username IS NOT NULL AND username != LOWER(TRIM(username))',
    )
  const createUniqueIndex = () =>
    client.execute(
      'CREATE UNIQUE INDEX IF NOT EXISTS user_username_unique ON user(username)',
    )

  await client.execute(
    "UPDATE user SET username = NULL WHERE username IS NOT NULL AND TRIM(username) = ''",
  )

  let needsRepair = false
  try {
    await normalize()
  } catch (error) {
    if (!isUniqueConstraintError(error)) throw error
    needsRepair = true
  }
  try {
    await createUniqueIndex()
  } catch (error) {
    if (!isUniqueConstraintError(error)) throw error
    needsRepair = true
  }
  if (!needsRepair) return

  await repairDuplicateUsernames()
  await normalize()
  await createUniqueIndex()
}

export function ensureUsernameSchema(): Promise<void> {
  if (typeof window !== 'undefined') return Promise.resolve()
  if (!globalForUsernames.__kylrixUsernameSchemaReady) {
    globalForUsernames.__kylrixUsernameSchemaReady = migrateUsernameSchema().catch((error) => {
      globalForUsernames.__kylrixUsernameSchemaReady = undefined
      throw error
    })
  }
  return globalForUsernames.__kylrixUsernameSchemaReady
}

export async function assignUsernameForNewUser(
  userData: Record<string, unknown>,
): Promise<{ username: string; displayUsername: string }> {
  const email = typeof userData.email === 'string' ? userData.email : null
  const name = typeof userData.name === 'string' ? userData.name : null
  const userId = typeof userData.id === 'string' ? userData.id : null
  await ensureUsernameSchema()
  const username = await pickAvailableUsername({ email, name, userId })
  const existingDisplay =
    typeof userData.displayUsername === 'string' && userData.displayUsername.trim()
      ? userData.displayUsername.trim()
      : null
  return { username, displayUsername: existingDisplay || username }
}

async function loadUserRow(
  userId: string,
  _fallback?: { email?: string | null; name?: string | null },
): Promise<UserRow | null> {
  const row = (
    await db
      .select({
        id: user.id,
        email: user.email,
        name: user.name,
        username: user.username,
        displayUsername: user.displayUsername,
        emailVerified: user.emailVerified,
      })
      .from(user)
      .where(eq(user.id, userId))
      .limit(1)
  ).at(0)
  if (!row) return null
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    username: row.username,
    displayUsername: row.displayUsername,
    emailVerified: Boolean(row.emailVerified),
  }
}

export async function ensureUsernameForUser(input: {
  id: string
  email?: string | null
  name?: string | null
}): Promise<string | null> {
  if (!input.id || typeof window !== 'undefined') return null
  await ensureUsernameSchema()
  const tried = new Set<string>()
  for (let attempt = 0; attempt < 12; attempt++) {
    const row = await loadUserRow(input.id, input)
    if (!row) return null
    if (!row.emailVerified) return null
    const current = typeof row.username === 'string' ? row.username.trim() : ''
    if (current) return current

    const candidate = await pickAvailableUsername(
      { email: row.email, name: row.name, userId: row.id },
      tried,
    )
    tried.add(candidate)
    try {
      const updated = await db
        .update(user)
        .set({
          username: candidate,
          displayUsername: row.displayUsername?.trim() || candidate,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(user.id, row.id),
            or(isNull(user.username), sql`TRIM(${user.username}) = ''`),
          ),
        )
        .returning({ username: user.username })
      const saved = updated.at(0)?.username?.trim()
      if (saved) return saved

      const refreshed = await loadUserRow(input.id, input)
      const existing = typeof refreshed?.username === 'string' ? refreshed.username.trim() : ''
      if (existing) return existing
    } catch (error) {
      if (!isUniqueConstraintError(error)) throw error
    }
  }
  const fallback = await loadUserRow(input.id, input)
  return typeof fallback?.username === 'string' && fallback.username.trim()
    ? fallback.username.trim()
    : null
}

export function normalizeClaimedUsername(raw: unknown): string {
  const value = String(raw ?? '')
    .trim()
    .replace(/^@+/, '')
    .toLowerCase()
  if (!isValidUsername(value)) {
    throw new UsernameClaimError(
      `Username must be ${USERNAME_MIN_LENGTH}-${USERNAME_MAX_LENGTH} characters and use only lowercase letters, numbers, dots, and underscores.`,
      400,
      'invalid_username',
    )
  }
  return value
}

export async function claimUsernameForUser(
  userId: string,
  raw: unknown,
): Promise<{ username: string; displayUsername: string }> {
  if (!userId || typeof window !== 'undefined') {
    throw new UsernameClaimError('Account not found', 404, 'account_not_found')
  }
  await ensureUsernameSchema()
  const row = await loadUserRow(userId)
  if (!row) throw new UsernameClaimError('Account not found', 404, 'account_not_found')
  if (!row.emailVerified) {
    throw new UsernameClaimError(
      'Verify an email for this actor before claiming a username.',
      403,
      'email_verification_required',
    )
  }
  const candidate = normalizeClaimedUsername(raw)
  if (await usernameTaken(candidate, userId)) {
    throw new UsernameClaimError('That username is already taken.', 409, 'username_taken')
  }
  try {
    await db
      .update(user)
      .set({
        username: candidate,
        displayUsername: candidate,
        updatedAt: new Date(),
      })
      .where(eq(user.id, userId))
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw new UsernameClaimError('That username is already taken.', 409, 'username_taken')
    }
    throw error
  }
  return { username: candidate, displayUsername: candidate }
}
