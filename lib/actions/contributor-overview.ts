'use server';

import { and, eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import * as schema from '@/lib/db/schema';
import { getAuthenticatedUserForBillingAction } from '@/lib/services/internal/billing';

export type ContributorContribution = {
  kind: 'pull_request' | 'commit';
  title: string;
  url: string;
  date: string;
};

export type ContributorOverview = {
  isContributor: boolean;
  githubUsername: string | null;
  lastContribution: ContributorContribution | null;
  graceEndsAt: string | null;
  checkedAt: string | null;
};

const CACHE_TTL_MS = 5 * 60 * 1000;
const GRACE_PERIOD_MS = 30 * 24 * 60 * 60 * 1000;
const REPO = 'Kylrix/kylrix';

const overviewCache = new Map<string, { data: ContributorOverview; expiresAt: number }>();

function parseMetadata(raw: unknown): Record<string, unknown> {
  if (!raw) return {};
  if (typeof raw === 'object') return raw as Record<string, unknown>;
  try {
    const parsed = JSON.parse(String(raw));
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

async function resolveGitHubIdentity(
  accountId: string,
  accessToken: string | null,
): Promise<{ username: string | null; headers: Record<string, string> }> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'Kylrix-Contributor-Overview',
  };
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;

  try {
    const endpoint = accessToken
      ? 'https://api.github.com/user'
      : `https://api.github.com/user/${accountId}`;
    const res = await fetch(endpoint, { headers, next: { revalidate: 600 } });
    if (res.ok) {
      const data = await res.json();
      if (data?.login) return { username: String(data.login), headers };
    }
  } catch {}

  return { username: null, headers };
}

async function fetchLastContribution(
  username: string,
  headers: Record<string, string>,
): Promise<ContributorContribution | null> {
  try {
    const query = encodeURIComponent(`repo:${REPO} is:pr is:merged author:${username}`);
    const res = await fetch(
      `https://api.github.com/search/issues?q=${query}&sort=updated&order=desc&per_page=1`,
      { headers, next: { revalidate: 600 } },
    );
    if (res.ok) {
      const data = await res.json();
      const item = data?.items?.[0];
      if (item) {
        return {
          kind: 'pull_request',
          title: String(item.title || 'Pull request'),
          url: String(item.html_url || ''),
          date: String(item.closed_at || item.updated_at || item.created_at || ''),
        };
      }
    }
  } catch {}

  try {
    const query = encodeURIComponent(`repo:${REPO} author:${username}`);
    const res = await fetch(
      `https://api.github.com/search/commits?q=${query}&sort=committer-date&order=desc&per_page=1`,
      {
        headers: { ...headers, Accept: 'application/vnd.github.cloak-preview+json' },
        next: { revalidate: 600 },
      },
    );
    if (res.ok) {
      const data = await res.json();
      const item = data?.items?.[0];
      if (item) {
        const message = String(item.commit?.message || 'Commit').split('\n')[0];
        return {
          kind: 'commit',
          title: message,
          url: String(item.html_url || ''),
          date: String(item.commit?.author?.date || item.commit?.committer?.date || ''),
        };
      }
    }
  } catch {}

  return null;
}

export async function getContributorOverviewAction(): Promise<ContributorOverview | null> {
  const user = await getAuthenticatedUserForBillingAction();
  const userId = user?.$id;
  if (!userId) return null;

  const cached = overviewCache.get(userId);
  if (cached && cached.expiresAt > Date.now()) return cached.data;

  try {
    const [userRows, subRows, accountRows] = await Promise.all([
      db
        .select({
          isContributor: schema.user.isContributor,
          contributorLastCheckedAt: schema.user.contributorLastCheckedAt,
        })
        .from(schema.user)
        .where(eq(schema.user.id, userId))
        .limit(1),
      db
        .select({ metadata: schema.subscriptions.metadata })
        .from(schema.subscriptions)
        .where(eq(schema.subscriptions.userId, userId))
        .limit(10),
      db
        .select({ accountId: schema.account.accountId, accessToken: schema.account.accessToken })
        .from(schema.account)
        .where(and(eq(schema.account.userId, userId), eq(schema.account.providerId, 'github')))
        .limit(1),
    ]);

    let graceEndsAt: string | null = null;
    let githubUsername: string | null = null;

    for (const row of subRows) {
      const meta = parseMetadata(row.metadata);
      if (meta.contributorGrant !== true) continue;
      if (typeof meta.expiresAt === 'string' && meta.expiresAt) graceEndsAt = meta.expiresAt;
      if (typeof meta.githubUsername === 'string' && meta.githubUsername) {
        githubUsername = meta.githubUsername;
      }
    }

    const checkedAt = userRows[0]?.contributorLastCheckedAt ?? null;
    if (!graceEndsAt && checkedAt) {
      const checkedMs = new Date(checkedAt).getTime();
      if (Number.isFinite(checkedMs)) {
        graceEndsAt = new Date(checkedMs + GRACE_PERIOD_MS).toISOString();
      }
    }

    const isContributor = Boolean(userRows[0]?.isContributor || githubUsername);

    let headers: Record<string, string> = {
      Accept: 'application/vnd.github+json',
      'User-Agent': 'Kylrix-Contributor-Overview',
    };
    const account = accountRows[0];
    if (account) {
      const identity = await resolveGitHubIdentity(account.accountId, account.accessToken ?? null);
      githubUsername = githubUsername || identity.username;
      headers = identity.headers;
    }

    const lastContribution = githubUsername
      ? await fetchLastContribution(githubUsername, headers)
      : null;

    const data: ContributorOverview = {
      isContributor,
      githubUsername,
      lastContribution,
      graceEndsAt,
      checkedAt,
    };

    overviewCache.set(userId, { data, expiresAt: Date.now() + CACHE_TTL_MS });
    return data;
  } catch {
    return null;
  }
}
