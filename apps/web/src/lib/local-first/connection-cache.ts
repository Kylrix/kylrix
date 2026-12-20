import { getShellUser } from './shell-store'

function cacheScope(): string {
  return getShellUser()?.id ?? 'guest'
}

export function telegramStatusCacheKey(): string {
  return `telegram:status:${cacheScope()}`
}

export function telegramPreferencesCacheKey(): string {
  return `telegram:preferences:${cacheScope()}`
}

export function discordStatusCacheKey(): string {
  return `discord:status:${cacheScope()}`
}

export function workspaceDefaultInviteCacheKey(workspaceId: string): string {
  return `workspace:invite-default:${cacheScope()}:${workspaceId}`
}

export function workspaceScopedInvitesCacheKey(workspaceId: string): string {
  return `workspace:invites:${cacheScope()}:${workspaceId}`
}
