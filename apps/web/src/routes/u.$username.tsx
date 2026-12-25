import { useCallback, useEffect, useState } from 'react'
import { ogImageUrl, pageHead, plainExcerpt } from '../lib/site-meta'
import { createFileRoute, Link } from '@tanstack/react-router'
import { BookOpen, CalendarDays, FileText, GitCommit, Globe, Inbox, Link2, Palette, Sparkles, UserRound, Wallet } from 'lucide-react'
import { formatDateLabel, formatRelativeTime } from '../lib/format'
import { bannerBackground } from '../lib/profile-banner'
import type { ProfileBannerStyle } from '../lib/profile-banner'
import type { ProfileDetails, PublicProfile } from '../server/profiles'
import { getPublicProfileForUsername } from '../server/profiles'
import type { ContributorOverview } from '../server/contributors'
import { getContributorOverviewForUsername } from '../server/contributors'
import type { SessionUser } from '../server/session'
import {
  flushPendingProfilePatch,
  readCachedContributorSync,
  readCachedOwnProfileSync,
  readCachedPublicProfileSync,
  writeCachedContributor,
  writeCachedOwnProfile,
  writeCachedPublicProfile,
} from '../lib/local-first/profile-cache'
import { hydrateOfflineMemory, readCacheSync, subscribeLocalChanges } from '../lib/offline/store'
import { Logo } from '../components/brand/Logo'
import { SignInButton } from '../components/auth/SignInButton'
import { IdentityAvatar } from '../components/common/IdentityAvatar'
import { MarkdownContent } from '../components/markdown/MarkdownContent'
import { ProfileSidebar } from '../components/settings/ProfileSidebar'
import { NulrixComingSoonPanel } from '../components/shell/NulrixComingSoonPanel'

export const Route = createFileRoute('/u/$username')({
  loader: async ({ params }) => {
    if (typeof window !== 'undefined') {
      await hydrateOfflineMemory().catch(() => undefined)
      const cachedProfile = readCachedPublicProfileSync(params.username)
      if (cachedProfile) {
        const cachedUser = readCachedShellUser()
        const isSelf = cachedUser
          ? cachedUser.id === cachedProfile.userId
          : cachedProfile.isSelf
        const profile = { ...cachedProfile, isSelf }
        const ownProfile =
          isSelf && cachedUser
            ? (readCachedOwnProfileSync(cachedUser.id) ?? {
                displayName: profile.displayName,
                bio: profile.bio,
                website: profile.website,
                banner: profile.banner,
              })
            : null
        return {
          signedIn: Boolean(cachedUser),
          profile,
          contributor: readCachedContributorSync(params.username),
          viewer: cachedUser,
          ownProfile,
          fromCache: true,
        }
      }
    }
    const { signedIn, profile, viewer, ownProfile } = await getPublicProfileForUsername({
      data: { username: params.username },
    })
    const contributor: ContributorOverview | null = profile
      ? await getContributorOverviewForUsername({ data: { username: profile.username } }).catch(
          () => null,
        )
      : null
    if (typeof window !== 'undefined') {
      const effectiveProfile = profile ? await writeCachedPublicProfile(profile) : null
      const effectiveOwn =
        viewer && ownProfile
          ? await writeCachedOwnProfile(viewer.id, ownProfile, { username: viewer.username })
          : ownProfile
      if (profile && contributor) await writeCachedContributor(profile.username, contributor)
      return {
        signedIn,
        profile: effectiveProfile,
        contributor,
        viewer,
        ownProfile: effectiveOwn,
        fromCache: false,
      }
    }
    return { signedIn, profile, contributor, viewer, ownProfile, fromCache: false }
  },
  head: ({ loaderData, params }) => {
    const profile = loaderData?.profile ?? null
    const title = profile?.displayName || (profile ? `@${profile.username}` : 'Profile')
    return pageHead({
      title: `${title} · Kylrix`,
      description: plainExcerpt(
        profile?.bio,
        profile ? `@${profile.username} on Kylrix.` : 'A public profile on Kylrix.',
        160,
      ),
      path: `/u/${params.username}`,
      image: ogImageUrl({ kind: 'profile', id: profile?.username ?? params.username }),
      imageAlt: title,
      type: 'profile',
    })
  },
  component: PublicProfilePage,
})

function readCachedShellUser(): SessionUser | null {
  const entry = readCacheSync<{ user: SessionUser | null }>('shell')
  return entry?.items[0]?.user ?? null
}

function safeUrl(raw: string | null): string | null {
  if (!raw) return null
  try {
    const url = new URL(raw.startsWith('http') ? raw : `https://${raw}`)
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.toString() : null
  } catch {
    return null
  }
}

function PublicProfilePage() {
  const loaderData = Route.useLoaderData()
  const params = Route.useParams()
  const [signedInState, setSignedInState] = useState(loaderData.signedIn)
  const [profileState, setProfileState] = useState<PublicProfile | null>(loaderData.profile)
  const [contributorState, setContributorState] = useState<ContributorOverview | null>(
    loaderData.contributor,
  )
  const [viewerState, setViewerState] = useState<SessionUser | null>(loaderData.viewer)
  const [ownProfileState, setOwnProfileState] = useState<ProfileDetails | null>(
    loaderData.ownProfile,
  )
  const [previewBanner, setPreviewBanner] = useState<ProfileBannerStyle | null>(null)
  const [editingProfile, setEditingProfile] = useState(false)
  const [nulrixPanel, setNulrixPanel] = useState<'inbox' | 'wallet' | null>(null)

  useEffect(() => {
    const cached = loaderData.profile
      ? readCachedPublicProfileSync(loaderData.profile.username)
      : null
    setSignedInState(loaderData.signedIn)
    setProfileState(
      loaderData.profile
        ? cached
          ? { ...loaderData.profile, ...cached }
          : loaderData.profile
        : null,
    )
    setContributorState(loaderData.contributor)
    setViewerState(loaderData.viewer)
    setOwnProfileState(loaderData.ownProfile)
  }, [loaderData])

  useEffect(() => {
    if (loaderData.fromCache) return
    if (loaderData.profile) void writeCachedPublicProfile(loaderData.profile)
    if (loaderData.viewer && loaderData.ownProfile) {
      void writeCachedOwnProfile(loaderData.viewer.id, loaderData.ownProfile, {
        username: loaderData.viewer.username,
      })
    }
    if (loaderData.profile && loaderData.contributor) {
      void writeCachedContributor(loaderData.profile.username, loaderData.contributor)
    }
  }, [loaderData])

  useEffect(() => {
    const apply = () => {
      const activeViewer = viewerState
      const own = activeViewer ? readCachedOwnProfileSync(activeViewer.id) : null
      setProfileState((previous) => {
        if (!previous) return previous
        const isSelf = activeViewer ? activeViewer.id === previous.userId : previous.isSelf
        if (own && isSelf) {
          return {
            ...previous,
            displayName: own.displayName ?? previous.displayName,
            bio: own.bio,
            website: own.website,
            banner: own.banner,
            isSelf: true,
          }
        }
        const cached = readCachedPublicProfileSync(params.username)
        if (!cached) return { ...previous, isSelf }
        return { ...previous, ...cached, isSelf }
      })
      if (own && activeViewer && profileState?.userId === activeViewer.id) {
        setOwnProfileState(own)
      }
    }
    return subscribeLocalChanges((change) => {
      if (change.store !== 'cache') return
      if (!change.id.startsWith('profile:')) return
      apply()
    })
  }, [params.username, viewerState, profileState?.userId])

  useEffect(() => {
    if (!loaderData.fromCache) return
    let cancelled = false
    const isCancelled = () => cancelled
    void (async () => {
      try {
        const fresh = await getPublicProfileForUsername({
          data: { username: params.username },
        })
        if (isCancelled()) return
        let effectiveProfile = fresh.profile
        if (fresh.profile) {
          effectiveProfile = await writeCachedPublicProfile(fresh.profile)
        }
        let effectiveOwn = fresh.ownProfile
        if (fresh.viewer && fresh.ownProfile) {
          effectiveOwn = await writeCachedOwnProfile(fresh.viewer.id, fresh.ownProfile, {
            username: fresh.viewer.username,
          })
        }
        let freshContributor: ContributorOverview | null = null
        if (fresh.profile) {
          freshContributor = await getContributorOverviewForUsername({
            data: { username: fresh.profile.username },
          }).catch(() => null)
          if (freshContributor) {
            await writeCachedContributor(fresh.profile.username, freshContributor)
          }
        }
        if (isCancelled()) return
        setSignedInState(fresh.signedIn)
        setViewerState(fresh.viewer)
        setOwnProfileState(effectiveOwn)
        setContributorState(freshContributor)
        setProfileState(
          effectiveProfile
            ? {
                ...effectiveProfile,
                isSelf: fresh.viewer
                  ? fresh.viewer.id === effectiveProfile.userId
                  : effectiveProfile.isSelf,
              }
            : null,
        )
      } catch {
        /* keep the local cache when the background refresh fails */
      }
    })()
    return () => {
      cancelled = true
    }
  }, [loaderData.fromCache, params.username])

  useEffect(() => {
    if (viewerState?.id) void flushPendingProfilePatch(viewerState.id)
  }, [viewerState?.id])

  const handleBannerPreview = useCallback((next: ProfileBannerStyle | null) => {
    setPreviewBanner(next)
  }, [])

  const handleProfileUpdated = useCallback((nextDetails: ProfileDetails) => {
    setPreviewBanner(null)
    setOwnProfileState(nextDetails)
    setProfileState((previous) =>
      previous
        ? {
            ...previous,
            displayName: nextDetails.displayName ?? previous.displayName,
            bio: nextDetails.bio,
            website: nextDetails.website,
            banner: nextDetails.banner,
          }
        : previous,
    )
  }, [])

  const signedIn = signedInState
  const viewer = viewerState
  const contributor = contributorState
  const profile = profileState
    ? {
        ...profileState,
        isSelf: viewer ? viewer.id === profileState.userId : profileState.isSelf,
      }
    : null
  const ownProfile = ownProfileState
  const website = safeUrl(profile?.website ?? null)
  const socials = Object.entries(profile?.socialLinks ?? {})
    .map(([label, href]) => ({ label, href: safeUrl(href) }))
    .filter((entry): entry is { label: string; href: string } => Boolean(entry.href))
  const showContributorCard = Boolean(
    contributor && (contributor.isContributor || contributor.recentCommits.length > 0),
  )
  const publishedItems = profile?.published ?? []
  const publishedGroups = Array.from(
    publishedItems.reduce((groups, item) => {
      const key = item.category || 'update'
      const existing = groups.get(key) ?? []
      existing.push(item)
      groups.set(key, existing)
      return groups
    }, new Map<string, typeof publishedItems>()),
  ).sort((a, b) => b[1].length - a[1].length)
  const ownDetails =
    profile && viewer && profile.isSelf
      ? (ownProfile ?? {
          displayName: profile.displayName,
          bio: profile.bio,
          website: profile.website,
          banner: profile.banner,
        })
      : null

  return (
    <div className="min-h-dvh bg-[var(--ob-canvas)] text-[var(--ob-text)]">
      <header className="border-b border-[var(--ob-border)] bg-[var(--ob-surface)]">
        <div className="mx-auto flex h-14 w-full max-w-3xl items-center justify-between px-4 sm:px-6">
          <Logo size={24} to="/" />
          {signedIn ? (
            <Link
              to="/settings"
              className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 py-1.5 text-sm font-medium text-white transition-colors hover:border-[var(--ob-border-strong)]"
            >
              Settings
            </Link>
          ) : (
            <SignInButton className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 py-1.5 text-sm font-medium text-white transition-colors hover:border-[var(--ob-border-strong)]" />
          )}
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6 md:py-12">
        {!profile ? (
          <div className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-8 text-center">
            <UserRound size={22} className="mx-auto text-white" />
            <h1 className="mt-3 text-lg font-semibold text-[var(--ob-text-strong)]">
              No one here by that name
            </h1>
            <p className="mx-auto mt-1 max-w-sm text-sm text-white">
              This profile link may be mistyped, or the handle was released.
            </p>
          </div>
        ) : (
          <>
            <article className="overflow-hidden rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)]">
              <div className="relative">
                <div
                  className="h-24"
                  style={{ background: bannerBackground(previewBanner ?? profile.banner) }}
                  aria-hidden="true"
                />
                {profile.isSelf && viewer && (
                  <button
                    type="button"
                    onClick={() => setEditingProfile(true)}
                    className="absolute top-3 right-3 inline-flex items-center gap-1.5 rounded-lg border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--ob-text)] shadow-sm transition-colors hover:border-[var(--ob-border-strong)]"
                  >
                    <Palette size={12} />
                    Customize banner
                  </button>
                )}
              </div>
              <div className="px-5 pb-5 sm:px-7 sm:pb-7">
                <div className="-mt-9 flex items-end justify-between gap-3">
                  <IdentityAvatar
                    src={profile.avatarUrl}
                    alt={profile.displayName}
                    userId={profile.userId}
                    displayName={profile.displayName}
                    username={profile.username}
                    size={72}
                    borderRadius={16}
                    className="border-4 border-[var(--ob-surface)]"
                  />
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setNulrixPanel('inbox')}
                      aria-label="Inbox"
                      aria-haspopup="dialog"
                      title="Inbox"
                      className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] text-white transition-colors hover:border-[var(--ob-border-strong)]"
                    >
                      <Inbox size={16} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setNulrixPanel('wallet')}
                      aria-label="Wallet"
                      aria-haspopup="dialog"
                      title="Wallet"
                      className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] text-white transition-colors hover:border-[var(--ob-border-strong)]"
                    >
                      <Wallet size={16} />
                    </button>
                    {profile.isSelf && viewer && (
                      <button
                        type="button"
                        onClick={() => setEditingProfile(true)}
                        className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:border-[var(--ob-border-strong)]"
                      >
                        Edit profile
                      </button>
                    )}
                  </div>
                </div>

                <h1 className="mt-3 text-xl font-semibold tracking-tight text-[var(--ob-text-strong)]">
                  {profile.displayName}
                </h1>
                <p className="text-sm text-white">@{profile.username}</p>

                {profile.bio && (
                  <MarkdownContent
                    content={profile.bio}
                    className="mt-3 break-words text-sm leading-6 text-[var(--ob-text)]"
                  />
                )}

                <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-white">
                  {profile.joinedAt && (
                    <span className="inline-flex items-center gap-1.5">
                      <CalendarDays size={12} />
                      Joined {formatDateLabel(profile.joinedAt)}
                    </span>
                  )}
                  {website && (
                    <a
                      href={website}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="inline-flex items-center gap-1.5 text-white hover:underline"
                    >
                      <Globe size={12} />
                      {new URL(website).hostname.replace(/^www\./, '')}
                    </a>
                  )}
                </div>

                {socials.length > 0 && (
                  <div className="mt-4 flex flex-wrap gap-2 border-t border-[var(--ob-border)] pt-4">
                    {socials.map((entry) => (
                      <a
                        key={entry.label}
                        href={entry.href}
                        target="_blank"
                        rel="noreferrer noopener"
                        className="inline-flex items-center gap-1.5 rounded-full border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-2.5 py-1 text-[11px] font-medium text-white transition-colors hover:border-[var(--ob-border-strong)]"
                      >
                        <Link2 size={11} />
                        {entry.label}
                      </a>
                    ))}
                  </div>
                )}
              </div>
            </article>

            {showContributorCard && contributor && (
              <section className="mt-4 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-5 sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <GitCommit size={16} className="text-white" />
                    <div>
                      <h2 className="text-sm font-semibold text-[var(--ob-text-strong)]">
                        Recent commits
                      </h2>
                      <p className="text-[11px] text-white">
                        Kylrix/kylrix · run branch
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {contributor.githubUsername && (
                      <span className="font-mono text-[11px] text-white">
                        @{contributor.githubUsername}
                      </span>
                    )}
                    {contributor.isContributor && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-[var(--ob-success)]/30 bg-[var(--ob-success)]/10 px-2 py-0.5 text-[10px] font-semibold text-white">
                        <Sparkles size={10} />
                        Contributor
                      </span>
                    )}
                  </div>
                </div>

                {contributor.recentCommits.length > 0 ? (
                  <ul className="mt-4 flex flex-col gap-2">
                    {contributor.recentCommits.map((commit) => (
                      <li key={`${commit.sha}-${commit.date}`}>
                        <a
                          href={commit.url}
                          target="_blank"
                          rel="noreferrer noopener"
                          className="flex items-start justify-between gap-3 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-3 transition-colors hover:border-[var(--ob-border-strong)]"
                        >
                          <div className="min-w-0 space-y-1">
                            <p className="flex items-start gap-2 text-xs font-semibold leading-snug text-[var(--ob-text-strong)]">
                              <GitCommit
                                size={14}
                                className="mt-0.5 shrink-0 text-white"
                              />
                              <span className="break-words">{commit.message}</span>
                            </p>
                            <p className="pl-[22px] text-[10px] text-white">
                              {formatDateLabel(commit.date)}
                            </p>
                          </div>
                          <span className="shrink-0 rounded-lg border border-[var(--ob-border)] bg-[var(--ob-surface)] px-2 py-0.5 font-mono text-[10px] text-white">
                            {commit.sha}
                          </span>
                        </a>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-4 text-xs text-white">
                    No recent commits on the run branch yet.
                  </p>
                )}
              </section>
            )}

            <section className="mt-4 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-[var(--ob-text-strong)]">
                    Published
                  </h2>
                  <p className="text-[11px] text-white">
                    Everything @{profile.username} has shared to the feed, grouped by category.
                  </p>
                </div>
                <span className="rounded-lg border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-wider text-white">
                  {publishedItems.length} {publishedItems.length === 1 ? 'item' : 'items'}
                </span>
              </div>

              {publishedItems.length === 0 ? (
                <div className="mt-5 rounded-xl border border-dashed border-[var(--ob-border)] bg-[var(--ob-canvas)] p-6 text-center">
                  <BookOpen size={18} className="mx-auto text-white" />
                  <p className="mt-2 text-xs text-white">
                    Nothing published yet. When {profile.isSelf ? 'you publish' : '@' + profile.username + ' publishes'} an
                    article, form, goal, event, flow, session, or update, it will appear here.
                  </p>
                </div>
              ) : (
                <div className="mt-5 flex flex-col gap-5">
                  {publishedGroups.map(([category, items]) => (
                    <div key={category}>
                      <div className="flex items-center gap-2">
                        <FileText size={12} className="text-white" />
                        <h3 className="font-mono text-[10px] font-black uppercase tracking-[0.14em] text-white">
                          {category === 'agent_session' ? 'agent sessions' : category === 'progress' ? 'progress' : category}
                        </h3>
                        <span className="font-mono text-[10px] text-white">{items.length}</span>
                      </div>
                      <div className="mt-2 grid gap-2 sm:grid-cols-2">
                        {items.map((item) => {
                          const href = item.href || `/feed/${item.id}`
                          const excerpt =
                            item.summary ||
                            item.body.replace(/[#>*_`~\-[\]()!]/g, ' ').replace(/\s+/g, ' ').trim()
                          return (
                            <a
                              key={item.id}
                              href={href}
                              className="group flex flex-col gap-1.5 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-3.5 transition-colors hover:border-[var(--ob-border-strong)]"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <p className="line-clamp-2 break-words text-xs font-bold leading-snug text-[var(--ob-text-strong)]">
                                  {item.title || 'Untitled update'}
                                </p>
                                {item.category === 'article' && (
                                  <BookOpen size={12} className="mt-0.5 shrink-0 text-white" />
                                )}
                              </div>
                              {excerpt && (
                                <p className="line-clamp-2 break-words text-[11px] leading-snug text-white">
                                  {excerpt}
                                </p>
                              )}
                              <div className="mt-auto flex items-center justify-between gap-2 pt-1 font-mono text-[9px] text-white">
                                <span>{category}</span>
                                <span>{formatRelativeTime(item.publishedAt || item.createdAt)}</span>
                              </div>
                            </a>
                          )
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </main>

      <NulrixComingSoonPanel
        open={nulrixPanel === 'inbox'}
        onClose={() => setNulrixPanel(null)}
        feature="inbox"
      />
      <NulrixComingSoonPanel
        open={nulrixPanel === 'wallet'}
        onClose={() => setNulrixPanel(null)}
        feature="wallet"
      />

      {viewer && ownDetails && (
        <ProfileSidebar
          open={editingProfile}
          onClose={() => setEditingProfile(false)}
          user={viewer}
          profile={ownDetails}
          onBannerPreview={handleBannerPreview}
          onProfileUpdated={handleProfileUpdated}
        />
      )}
    </div>
  )
}
