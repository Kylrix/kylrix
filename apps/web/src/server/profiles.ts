import { createServerFn } from '@tanstack/react-start'
import type { AvatarStyle } from '../lib/avatar-style'
import { sanitizeAvatarStyle } from '../lib/avatar-style'
import { sanitizeProfileBanner } from '../lib/profile-banner'
import type { ProfileBannerStyle } from '../lib/profile-banner'
import type { FeedItem } from '../lib/feed'
import {
  getMyProfileDetailsForRequest,
  getPublicProfilePageForRequest,
  updateProfileDetailsForRequest,
} from './profiles.server'

export type PublicProfile = {
  userId: string
  username: string
  displayName: string
  bio: string | null
  avatarUrl: string | null
  website: string | null
  socialLinks: Record<string, string> | null
  banner: ProfileBannerStyle | null
  joinedAt: string | null
  isSelf: boolean
  published?: FeedItem[]
}

export type ProfileDetails = {
  displayName: string | null
  bio: string | null
  website: string | null
  banner: ProfileBannerStyle | null
  avatarStyle?: AvatarStyle | null
  providerAvatarUrl?: string | null
}

export const getMyProfileDetails = createServerFn({ method: 'GET' }).handler(
  () => getMyProfileDetailsForRequest(),
)

export const getPublicProfileForUsername = createServerFn({ method: 'GET' })
  .validator((input: unknown) => ({
    username:
      typeof input === 'object' && input !== null
        ? String((input as Record<string, unknown>).username ?? '')
        : '',
  }))
  .handler(({ data }) => getPublicProfilePageForRequest(data.username))

export const updateProfileDetails = createServerFn({ method: 'POST' })
  .validator(
    (input: {
      displayName?: string
      bio?: string
      website?: string
      banner?: unknown
      avatarStyle?: unknown
    }) => ({
      displayName: typeof input.displayName === 'string' ? input.displayName : undefined,
      bio: typeof input.bio === 'string' ? input.bio : undefined,
      website: typeof input.website === 'string' ? input.website : undefined,
      banner: input.banner === undefined ? undefined : sanitizeProfileBanner(input.banner),
      avatarStyle:
        input.avatarStyle === undefined ? undefined : sanitizeAvatarStyle(input.avatarStyle),
    }),
  )
  .handler(({ data }) => updateProfileDetailsForRequest(data))
