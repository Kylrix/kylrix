import { useState } from 'react'
import { ogImageUrl, pageHead, plainExcerpt } from '../lib/site-meta'
import { createFileRoute, Link } from '@tanstack/react-router'
import { CalendarDays, GitCommit, Globe, Inbox, Link2, Palette, Sparkles, UserRound, Wallet } from 'lucide-react'
import { formatDateLabel } from '../lib/format'
import { bannerBackground } from '../lib/profile-banner'
import { getPublicProfileForUsername } from '../server/profiles'
import type { ContributorOverview } from '../server/contributors'
import { getContributorOverviewForUsername } from '../server/contributors'
import { Logo } from '../components/brand/Logo'
import { SignInButton } from '../components/auth/SignInButton'
import { IdentityAvatar } from '../components/common/IdentityAvatar'
import { MarkdownContent } from '../components/markdown/MarkdownContent'
import { ProfileSidebar } from '../components/settings/ProfileSidebar'
import { NulrixComingSoonPanel } from '../components/shell/NulrixComingSoonPanel'

export const Route = createFileRoute('/u/$username')({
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
  loader: async ({ params }) => {
    const { signedIn, profile, viewer, ownProfile } = await getPublicProfileForUsername({
      data: { username: params.username },
    })
    const contributor: ContributorOverview | null = profile
      ? await getContributorOverviewForUsername({ data: { username: profile.username } }).catch(
          () => null,
        )
      : null
    return { signedIn, profile, contributor, viewer, ownProfile }
  },
  component: PublicProfilePage,
})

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
  const { signedIn, profile, contributor, viewer, ownProfile } = Route.useLoaderData()
  const [editingProfile, setEditingProfile] = useState(false)
  const [nulrixPanel, setNulrixPanel] = useState<'inbox' | 'wallet' | null>(null)
  const website = safeUrl(profile?.website ?? null)
  const socials = Object.entries(profile?.socialLinks ?? {})
    .map(([label, href]) => ({ label, href: safeUrl(href) }))
    .filter((entry): entry is { label: string; href: string } => Boolean(entry.href))
  const showContributorCard = Boolean(
    contributor && (contributor.isContributor || contributor.recentCommits.length > 0),
  )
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
      <header className="border-b border-[var(--ob-border)] bg-[var(--ob-panel)]">
        <div className="mx-auto flex h-14 w-full max-w-3xl items-center justify-between px-4 sm:px-6">
          <Logo size={24} to="/" />
          {signedIn ? (
            <Link
              to="/settings"
              className="rounded-xl border border-[var(--ob-border)] px-3.5 py-1.5 text-sm font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]"
            >
              Settings
            </Link>
          ) : (
            <SignInButton className="rounded-xl border border-[var(--ob-border)] px-3.5 py-1.5 text-sm font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]" />
          )}
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6 md:py-12">
        {!profile ? (
          <div className="rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-8 text-center">
            <UserRound size={22} className="mx-auto text-[var(--ob-text-subtle)]" />
            <h1 className="mt-3 text-lg font-semibold text-[var(--ob-text-strong)]">
              No one here by that name
            </h1>
            <p className="mx-auto mt-1 max-w-sm text-sm text-[var(--ob-text-muted)]">
              This profile link may be mistyped, or the handle was released.
            </p>
          </div>
        ) : (
          <>
            <article className="overflow-hidden rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)]">
              <div className="relative">
                <div
                  className="h-24"
                  style={{ background: bannerBackground(profile.banner) }}
                  aria-hidden="true"
                />
                {profile.isSelf && viewer && (
                  <button
                    type="button"
                    onClick={() => setEditingProfile(true)}
                    className="absolute top-3 right-3 inline-flex items-center gap-1.5 rounded-lg border border-[var(--ob-border)] bg-[var(--ob-surface)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--ob-text)] shadow-sm transition-colors hover:bg-[var(--ob-hover)]"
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
                      className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]"
                    >
                      <Inbox size={16} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setNulrixPanel('wallet')}
                      aria-label="Wallet"
                      aria-haspopup="dialog"
                      title="Wallet"
                      className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]"
                    >
                      <Wallet size={16} />
                    </button>
                    {profile.isSelf && viewer && (
                      <button
                        type="button"
                        onClick={() => setEditingProfile(true)}
                        className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-3 py-1.5 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]"
                      >
                        Edit profile
                      </button>
                    )}
                  </div>
                </div>

                <h1 className="mt-3 text-xl font-semibold tracking-tight text-[var(--ob-text-strong)]">
                  {profile.displayName}
                </h1>
                <p className="text-sm text-[var(--ob-text-muted)]">@{profile.username}</p>

                {profile.bio && (
                  <MarkdownContent
                    content={profile.bio}
                    className="mt-3 break-words text-sm leading-6 text-[var(--ob-text)]"
                  />
                )}

                <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-[var(--ob-text-subtle)]">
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
                      className="inline-flex items-center gap-1.5 text-[var(--ob-primary)] hover:underline"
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
                        className="inline-flex items-center gap-1.5 rounded-full border border-[var(--ob-border)] px-2.5 py-1 text-[11px] font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]"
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
                    <GitCommit size={16} className="text-[var(--ob-success)]" />
                    <div>
                      <h2 className="text-sm font-semibold text-[var(--ob-text-strong)]">
                        Recent commits
                      </h2>
                      <p className="text-[11px] text-[var(--ob-text-subtle)]">
                        Kylrix/kylrix · run branch
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {contributor.githubUsername && (
                      <span className="font-mono text-[11px] text-[var(--ob-text-subtle)]">
                        @{contributor.githubUsername}
                      </span>
                    )}
                    {contributor.isContributor && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-[var(--ob-success)]/30 bg-[var(--ob-success)]/10 px-2 py-0.5 text-[10px] font-semibold text-[var(--ob-success)]">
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
                                className="mt-0.5 shrink-0 text-[var(--ob-success)]"
                              />
                              <span className="break-words">{commit.message}</span>
                            </p>
                            <p className="pl-[22px] text-[10px] text-[var(--ob-text-subtle)]">
                              {formatDateLabel(commit.date)}
                            </p>
                          </div>
                          <span className="shrink-0 rounded-lg border border-[var(--ob-border)] bg-[var(--ob-surface)] px-2 py-0.5 font-mono text-[10px] text-[var(--ob-text-muted)]">
                            {commit.sha}
                          </span>
                        </a>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-4 text-xs text-[var(--ob-text-muted)]">
                    No recent commits on the run branch yet.
                  </p>
                )}
              </section>
            )}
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
        />
      )}
    </div>
  )
}
