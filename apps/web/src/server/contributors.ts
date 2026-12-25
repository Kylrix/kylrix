import { createServerFn } from '@tanstack/react-start'
import {
  getContributorOverviewForUsernameForRequest,
  getMyContributorOverviewForRequest,
} from './contributors.server'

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

export const getMyContributorOverview = createServerFn({ method: 'GET' }).handler(() =>
  getMyContributorOverviewForRequest(),
)

export const getContributorOverviewForUsername = createServerFn({ method: 'POST' })
  .validator((input: unknown) => ({
    username:
      typeof input === 'object' && input !== null
        ? String((input as Record<string, unknown>).username ?? '')
        : '',
  }))
  .handler(({ data }) => getContributorOverviewForUsernameForRequest(data.username))
