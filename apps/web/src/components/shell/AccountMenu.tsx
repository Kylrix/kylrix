import { useEffect, useRef, useState } from 'react'
import { Link, useRouter } from '@tanstack/react-router'
import { LogOut, Settings, Sparkles, UserRound } from 'lucide-react'
import { authClient } from '../../lib/auth-client'
import { useLoginDrawer } from '../auth/LoginDrawerProvider'
import type { SessionUser } from '../../server/session'

export function AccountMenu({ user }: { user: SessionUser | null }) {
  const router = useRouter()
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
        onClick={openLogin}
        className="rounded-xl bg-[var(--ob-primary)] px-3.5 py-2 text-sm font-semibold text-[var(--ob-on-primary)] transition-opacity hover:opacity-90"
      >
        Sign in
      </button>
    )
  }

  const initial = (user.name || user.email).trim().charAt(0).toUpperCase()

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-label="Account"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="flex h-9 w-9 items-center justify-center overflow-hidden rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] text-sm font-semibold text-[var(--ob-text)] transition-colors hover:bg-[var(--ob-hover)]"
      >
        {user.image ? (
          <img src={user.image} alt="" className="h-full w-full object-cover" />
        ) : (
          initial || <UserRound size={16} />
        )}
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
            onClick={async () => {
              setOpen(false)
              await authClient.signOut()
              await router.invalidate()
              await router.navigate({ to: '/' })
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
