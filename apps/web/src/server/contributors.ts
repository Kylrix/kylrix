import { createServerFn } from '@tanstack/react-start'
import { getRequestHeaders } from '@tanstack/react-start/server'
import { and, eq } from 'drizzle-orm'
import { auth } from './auth'
import { db, schema } from './db/client'

export type ContributorCommit = {
  sha: string
  message: string
  url: string
  date: string
}

export type ContributorOverview = {
  isContributor: boolean
  githubUsername: string | null
  recentCommits: ContributorCommit[]
  graceEndsAt: string | null
  checkedAt: string | null
}

type GithubCommit = {
  sha?: string
  html_url?: string
  commit?: {
    message?: string
    author?: { date?: string }
    committer?: { date?: string }
  }
}

const REPO = 'Kylrix/kylrix'
const BRANCH = 'run'
const CACHE_TTL_MS = 5 * 60 * 1000
const GRACE_PERIOD_MS = 30 * 24 * 60 * 60 * 1000
const GITHUB_TIMEOUT_MS = 6_000

const overviewCache = new Map<string, { data: ContributorOverview; expiresAt: number }>()

function parseMetadata(raw: string | null): Record<string, unknown> {
  if (!raw) return {}
  try {
    const parsed: unknown = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}

function githubHeaders(accessToken: string | null): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'Kylrix-Contributor-Overview',
    'X-GitHub-Api-Version': '2022-11-28',
  }
  const token = accessToken || process.env.GITHUB_TOKEN || process.env.GH_TOKEN
  if (token) headers.Authorization = `Bearer ${token}`
  return headers
}

async function fetchGitHubJson(
  url: string,
  headers: Record<string, string>,
): Promise<unknown | null> {
  const attempts = [headers]
  if (headers.Authorization) {
    const publicHeaders = { ...headers }
    delete publicHeaders.Authorization
    attempts.push(publicHeaders)
  }
  for (const attempt of attempts) {
    try {
      const response = await fetch(url, {
        headers: attempt,
        cache: 'no-store',
        signal: AbortSignal.timeout(GITHUB_TIMEOUT_MS),
      })
      if (!response.ok) continue
      return await response.json()
    } catch {
      /* retry without auth when the stored token is stale or lacks access */
    }
  }
  return null
}

async function resolveGitHubUsername(params: {
  accountId: string | null
  accessToken: string | null
  metadataUsername: string | null
  headers: Record<string, string>
}): Promise<string | null> {
  if (params.accessToken) {
    const data = (await fetchGitHubJson('https://api.github.com/user', params.headers)) as {
      login?: string
    } | null
    if (data?.login) return String(data.login)
  }

  const accountId = params.accountId?.trim()
  if (accountId) {
    const data = (await fetchGitHubJson(
      `https://api.github.com/user/${encodeURIComponent(accountId)}`,
      params.headers,
    )) as { login?: string } | null
    if (data?.login) return String(data.login)
  }

  return params.metadataUsername
}

async function fetchRecentCommits(
  username: string,
  headers: Record<string, string>,
): Promise<ContributorCommit[]> {
  const query = new URLSearchParams({
    sha: BRANCH,
    author: username,
    per_page: '6',
  })
  const payload = await fetchGitHubJson(
    `https://api.github.com/repos/${REPO}/commits?${query.toString()}`,
    headers,
  )
  if (!Array.isArray(payload)) return []
  return (payload as GithubCommit[])
    .map((item) => {
      const sha = String(item.sha ?? '')
      const message = String(item.commit?.message ?? 'Commit').split('\n')[0]
      const url = String(item.html_url || (sha ? `https://github.com/${REPO}/commit/${sha}` : ''))
      const date = String(
        item.commit?.author?.date || item.commit?.committer?.date || '',
      )
      return { sha: sha.slice(0, 7), message, url, date }
    })
    .filter((commit) => commit.sha && commit.url)
}

export async function getContributorOverviewForUser(
  userId: string,
): Promise<ContributorOverview | null> {
  if (!userId) return null
  const cached = overviewCache.get(userId)
  if (cached && cached.expiresAt > Date.now()) return cached.data

  try {
    const [userRows, accountRows, subRows] = await Promise.all([
      db
        .select({
          isContributor: schema.user.isContributor,
          lastChecked: schema.user.contributorLastCheckedAt,
        })
        .from(schema.user)
        .where(eq(schema.user.id, userId))
        .limit(1),
      db
        .select({
          accountId: schema.account.accountId,
          accessToken: schema.account.accessToken,
        })
        .from(schema.account)
        .where(
          and(
            eq(schema.account.userId, userId),
            eq(schema.account.providerId, 'github'),
          ),
        )
        .limit(1),
      db
        .select({ metadata: schema.subscriptions.metadata })
        .from(schema.subscriptions)
        .where(eq(schema.subscriptions.userId, userId))
        .limit(10),
    ])

    let graceEndsAt: string | null = null
    let githubUsername: string | null = null
    let hasContributorGrant = false
    for (const row of subRows) {
      const meta = parseMetadata(row.metadata)
      if (meta.contributorGrant !== true) continue
      hasContributorGrant = true
      if (typeof meta.expiresAt === 'string' && meta.expiresAt) graceEndsAt = meta.expiresAt
      if (typeof meta.githubUsername === 'string' && meta.githubUsername) {
        githubUsername = meta.githubUsername
      }
    }

    const checkedAt = userRows.at(0)?.lastChecked ?? null
    if (!graceEndsAt && checkedAt) {
      const checkedMs = new Date(checkedAt).getTime()
      if (Number.isFinite(checkedMs)) {
        graceEndsAt = new Date(checkedMs + GRACE_PERIOD_MS).toISOString()
      }
    }

    const account = accountRows.at(0) ?? null
    const headers = githubHeaders(account?.accessToken ?? null)
    githubUsername = await resolveGitHubUsername({
      accountId: account?.accountId ?? null,
      accessToken: account?.accessToken ?? null,
      metadataUsername: githubUsername,
      headers,
    })

    const recentCommits = githubUsername
      ? await fetchRecentCommits(githubUsername, headers)
      : []

    const data: ContributorOverview = {
      isContributor: Boolean(userRows.at(0)?.isContributor || hasContributorGrant),
      githubUsername,
      recentCommits,
      graceEndsAt,
      checkedAt,
    }
    overviewCache.set(userId, { data, expiresAt: Date.now() + CACHE_TTL_MS })
    return data
  } catch {
    return null
  }
}

export const getMyContributorOverview = createServerFn({ method: 'GET' }).handler(
  async (): Promise<ContributorOverview | null> => {
    const session = await auth.api.getSession({ headers: getRequestHeaders() })
    if (!session) return null
    return getContributorOverviewForUser(session.user.id)
  },
)

export const getContributorOverviewForUsername = createServerFn({ method: 'POST' })
  .validator((input: unknown) => ({
    username:
      typeof input === 'object' && input !== null
        ? String((input as Record<string, unknown>).username ?? '')
        : '',
  }))
  .handler(async ({ data }): Promise<ContributorOverview | null> => {
    const raw = data.username.trim().replace(/^@/, '')
    if (!raw) return null
    const handle = raw.toLowerCase()

    const profileHit = (
      await db
        .select({ userId: schema.profiles.userId })
        .from(schema.profiles)
        .where(eq(schema.profiles.username, handle))
        .limit(1)
    ).at(0)
    let userId = profileHit?.userId ?? null

    if (!userId) {
      const idHit = (
        await db
          .select({ id: schema.user.id })
          .from(schema.user)
          .where(eq(schema.user.id, raw))
          .limit(1)
      ).at(0)
      userId = idHit?.id ?? null
    }

    if (!userId) {
      const handleHit = (
        await db
          .select({ id: schema.user.id })
          .from(schema.user)
          .where(eq(schema.user.username, handle))
          .limit(1)
      ).at(0)
      userId = handleHit?.id ?? null
    }

    if (!userId) return null
    return getContributorOverviewForUser(userId)
  })
