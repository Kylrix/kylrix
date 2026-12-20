import { useEffect, useRef, useState } from 'react'
import { Link } from '@tanstack/react-router'
import { LogOut, Settings, Sparkles, UserRound } from 'lucide-react'
import { IdentityAvatar } from '../common/IdentityAvatar'
import { useLoginDrawer } from '../auth/LoginDrawerProvider'
import { signOutAndReset } from '../../lib/multi-account'
import type { SessionUser } from '../../server/session'

export function AccountMenu({ user }: { user: SessionUser | null }) {
  const { open: openLogin } = useLoginDrawer()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: PointerEvent) => {
      if (!ref.current?.contains(event.target as Node)) setOpen(false)
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    window.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  if (!user) {
    return (
      <button
        type="button"
        onClick={() => openLogin()}
        className="rounded-xl bg-[var(--ob-primary)] px-3.5 py-2 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90"
      >
        Sign in
      </button>
    )
  }

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-label="Account"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] text-sm font-semibold text-[var(--ob-text)] transition-colors hover:bg-[var(--ob-hover)]"
      >
        <IdentityAvatar
          src={user.image}
          userId={user.id}
          displayName={user.name}
          username={user.username}
          email={user.email}
          size={36}
          borderRadius={12}
        />
      </button>
      {open && (
        <div
          role="menu"
          className="absolute right-0 z-30 mt-2 w-60 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface-raised)] p-1 shadow-xl"
        >
          <div className="px-3 py-2">
            <p className="truncate text-sm font-semibold text-[var(--ob-text-strong)]">{user.name}</p>
            <p className="truncate text-xs text-[var(--ob-text-muted)]">
              {user.username ? `@${user.username} · ` : ''}
              {user.email}
            </p>
          </div>
          {user.username && (
            <Link
              to="/u/$username"
              params={{ username: user.username }}
              role="menuitem"
              onClick={() => setOpen(false)}
              className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-[var(--ob-text)] transition-colors hover:bg-[var(--ob-hover)]"
            >
              <UserRound size={15} className="text-[var(--ob-text-muted)]" />
              Your profile
            </Link>
          )}
          <Link
            to="/pricing"
            role="menuitem"
            onClick={() => setOpen(false)}
            className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-[var(--ob-text)] transition-colors hover:bg-[var(--ob-hover)]"
          >
            <Sparkles size={15} className="text-[var(--ob-text-muted)]" />
            Upgrade
          </Link>
          <Link
            to="/settings"
            role="menuitem"
            onClick={() => setOpen(false)}
            className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-[var(--ob-text)] transition-colors hover:bg-[var(--ob-hover)]"
          >
            <Settings size={15} className="text-[var(--ob-text-muted)]" />
            Settings
          </Link>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false)
              void signOutAndReset()
            }}
            className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-[var(--ob-text)] transition-colors hover:bg-[var(--ob-hover)]"
          >
            <LogOut size={15} className="text-[var(--ob-text-muted)]" />
            Sign out
          </button>
        </div>
      )}
    </div>
  )
}
