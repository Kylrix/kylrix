import { createFileRoute, Link } from '@tanstack/react-router'
import { CalendarDays, Globe, Link2, UserRound } from 'lucide-react'
import { formatDateLabel } from '../lib/format'
import { ensureProfileForUser, getPublicProfile } from '../server/profiles'
import { getCurrentSession } from '../server/session'
import { Logo } from '../components/brand/Logo'
import { SignInButton } from '../components/auth/SignInButton'
import { MarkdownContent } from '../components/markdown/MarkdownContent'

export const Route = createFileRoute('/u/$username')({
  head: () => ({ meta: [{ title: 'Profile · Kylrix' }] }),
  loader: async ({ params }) => {
    const viewer = await getCurrentSession()
    if (viewer) await ensureProfileForUser(viewer.id)
    const profile = await getPublicProfile(params.username, viewer?.id ?? null)
    return { signedIn: Boolean(viewer), profile }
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

function initials(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0].toUpperCase())
      .join('') || 'K'
  )
}

function PublicProfilePage() {
  const { signedIn, profile } = Route.useLoaderData()
  const website = safeUrl(profile?.website ?? null)
  const socials = Object.entries(profile?.socialLinks ?? {})
    .map(([label, href]) => ({ label, href: safeUrl(href) }))
    .filter((entry): entry is { label: string; href: string } => Boolean(entry.href))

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
          <article className="overflow-hidden rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)]">
            <div className="h-24 bg-[var(--ob-canvas)]" />
            <div className="px-5 pb-5 sm:px-7 sm:pb-7">
              <div className="-mt-9 flex items-end justify-between gap-3">
                {profile.avatarUrl ? (
                  <img
                    src={profile.avatarUrl}
                    alt=""
                    className="h-18 w-18 rounded-2xl border-4 border-[var(--ob-surface)] object-cover"
                  />
                ) : (
                  <span className="flex h-18 w-18 items-center justify-center rounded-2xl border-4 border-[var(--ob-surface)] bg-[var(--ob-primary)] text-xl font-bold text-[var(--ob-on-primary)]">
                    {initials(profile.displayName)}
                  </span>
                )}
                {profile.isSelf && (
                  <Link
                    to="/settings"
                    className="rounded-xl border border-[var(--ob-border)] px-3 py-1.5 text-xs font-medium text-[var(--ob-text-muted)] transition-colors hover:bg-[var(--ob-hover)] hover:text-[var(--ob-text)]"
                  >
                    Edit profile
                  </Link>
                )}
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
        )}
      </main>
    </div>
  )
}
