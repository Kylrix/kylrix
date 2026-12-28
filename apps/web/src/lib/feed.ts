import type { JsonObject } from './json-value'

export type FeedCategory =
  | 'update'
  | 'article'
  | 'idea'
  | 'goal'
  | 'event'
  | 'form'
  | 'flow'
  | 'progress'
  | 'agent'
  | 'release'
  | 'announcement'
  | (string & {})

export type FeedActorKind = 'user' | 'agent' | 'system' | (string & {})

export type FeedObjectSnapshot = {
  id: string
  entityKind: string
  entityId: string
  title: string
  summary: string | null
  href: string | null
  imageUrl: string | null
  position: number
  metadata: JsonObject | null
  createdAt?: string | null
}

export type FeedItem = {
  id: string
  userId: string
  actorKind: FeedActorKind
  actorId: string | null
  actorName: string | null
  actorHandle: string | null
  actorAvatarUrl: string | null
  title: string
  body: string
  summary: string | null
  category: FeedCategory
  sourceKind: string | null
  sourceId: string | null
  href: string | null
  coverColor: string | null
  format: string
  metadata: JsonObject | null
  status: string
  isPublished: boolean
  isPinned: boolean
  isFeatured: boolean
  isDeleted: boolean
  publishedAt: string | null
  createdAt: string
  updatedAt: string
  objects: FeedObjectSnapshot[]
  likeCount?: number
  commentCount?: number
  repostCount?: number
  likedByViewer?: boolean
  repostedByViewer?: boolean
  repostModeByViewer?: FeedRepostMode | null
  savedByViewer?: boolean
}

export type FeedRepostMode = 'repost' | 'quote'

export type FeedInteractionState = {
  feedItemId: string
  likeCount: number
  commentCount: number
  repostCount: number
  liked: boolean
  reposted: boolean
  repostMode: FeedRepostMode | null
  saved: boolean
}

export type FeedRepostInfo = {
  repostOf: string
  kind: FeedRepostMode
  title: string | null
  summary: string | null
  author: string | null
  handle: string | null
  category: string | null
  href: string | null
}

export function feedRepostInfoFor(
  item: Pick<FeedItem, 'metadata'>,
): FeedRepostInfo | null {
  const meta = item.metadata
  const repostOf = typeof meta?.repostOf === 'string' && meta.repostOf ? meta.repostOf : null
  if (!repostOf) return null
  return {
    repostOf,
    kind: meta?.repostKind === 'quote' ? 'quote' : 'repost',
    title: typeof meta?.repostOfTitle === 'string' ? meta.repostOfTitle : null,
    summary: typeof meta?.repostOfSummary === 'string' ? meta.repostOfSummary : null,
    author: typeof meta?.repostOfAuthor === 'string' ? meta.repostOfAuthor : null,
    handle: typeof meta?.repostOfHandle === 'string' ? meta.repostOfHandle : null,
    category: typeof meta?.repostOfCategory === 'string' ? meta.repostOfCategory : null,
    href: typeof meta?.repostOfHref === 'string' ? meta.repostOfHref : null,
  }
}

export type SetFeedRepostInput = {
  feedItemId: string
  mode: FeedRepostMode | 'remove'
  body?: string | null
}

export type FeedComment = {
  id: string
  feedItemId: string
  userId: string
  authorName: string | null
  authorHandle: string | null
  authorAvatarUrl: string | null
  body: string
  createdAt: string
  updatedAt: string
}

export type FeedAttachmentInput = {
  entityKind: string
  entityId: string
  title?: string
  summary?: string | null
  href?: string | null
}

export type FeedActorInput = {
  actorKind?: FeedActorKind | null
  actorId?: string | null
  actorName?: string | null
  actorHandle?: string | null
  actorAvatarUrl?: string | null
}

export type CreateFeedItemInput = FeedActorInput & {
  id?: string
  title?: string
  body?: string
  summary?: string | null
  category?: FeedCategory
  coverColor?: string | null
  format?: string
  href?: string | null
  objects?: FeedAttachmentInput[]
}

export type UpdateFeedItemInput = {
  id: string
  expectedUpdatedAt?: string | null
  title?: string
  body?: string
  summary?: string | null
  category?: FeedCategory
  coverColor?: string | null
  format?: string
  isPinned?: boolean
  isPublished?: boolean
  href?: string | null
  objects?: FeedAttachmentInput[]
}

export type PublishableObjectKind =
  | 'idea'
  | 'goal'
  | 'event'
  | 'form'
  | 'flow'
  | 'agent_session'
  | 'agent'

export const PUBLISHABLE_OBJECT_KINDS: PublishableObjectKind[] = [
  'idea',
  'goal',
  'event',
  'form',
  'flow',
  'agent_session',
  'agent',
]

export const EXCLUDED_PUBLISH_KINDS = new Set([
  'vault',
  'vault_item',
  'vault_items',
  'secret',
  'secrets',
  'password',
  'passwords',
  'totp',
  'totp_secret',
  'totp_secrets',
  'auth_code',
  'auth_codes',
])

export type PublishableObject = {
  id: string
  kind: PublishableObjectKind
  title: string
  summary: string | null
  href: string
  isPublished: boolean
  updatedAt: string | null
}

export type PublishObjectInput = FeedActorInput & {
  sourceKind: PublishableObjectKind | string
  sourceId: string
  category?: FeedCategory
  title?: string
  body?: string
  summary?: string | null
  href?: string | null
  coverColor?: string | null
}

export type ArticleChapter = {
  id: string
  chapterId: string
  label: string | null
  position: number
  title: string
  summary: string | null
  content: string
  updatedAt: string | null
  href: string
}

export type PublicArticle = {
  id: string
  userId: string
  title: string
  summary: string | null
  content: string
  tags: string[]
  authorName: string | null
  authorHandle: string | null
  updatedAt: string
  chapters: ArticleChapter[]
}

export type ArticleChapterInput = {
  chapterId?: string
  title?: string
  content?: string
  summary?: string | null
  label?: string | null
}
