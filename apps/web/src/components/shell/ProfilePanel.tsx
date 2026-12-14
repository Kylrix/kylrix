import { useRouter, Link } from '@tanstack/react-router'
import {
  FolderKanban,
  LogOut,
  Settings,
  Sparkles,
  UserRound,
} from 'lucide-react'
import { Panel } from './Panel'
import { authClient } from '../../lib/auth-client'
import type { SessionUser } from '../../server/session'

export function ProfilePanel({
  open,
  onClose,
  user,
  onOpenWorkspaces,
}: {
  open: boolean
  onClose: () => void
  user: SessionUser | null
  onOpenWorkspaces: () => void
}) {
  const router = useRouter()
  const initial = user ? (user.name || user.email).trim().charAt(0).toUpperCase() : ''

  const signOut = async () => {
    onClose()
    await authClient.signOut()
    await router.invalidate()
    await router.navigate({ to: '/' })
  }

  const item =
    'flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-[var(--ob-text)] transition-colors hover:bg-[var(--ob-hover)]'

  return (
    <Panel open={open} onClose={onClose} title="Account" width={360}>
      {user ? (
        <>
          <div className="flex items-center gap-3 border-b border-[var(--ob-border)] px-4 py-4">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[var(--ob-chip)] text-base font-semibold text-[var(--ob-text-strong)]">
              {user.image ? (
                <img src={user.image} alt="" className="h-full w-full object-cover" />
              ) : (
                initial || <UserRound size={18} />
              )}
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-[var(--ob-text-strong)]">
                {user.name || 'Signed in'}
              </p>
              <p className="truncate text-xs text-[var(--ob-text-muted)]">
                {user.username ? `@${user.username} · ` : ''}
                {user.email}
              </p>
            </div>
          </div>

          <div className="flex flex-col gap-0.5 p-2">
            {user.username && (
              <Link
                to="/u/$username"
                params={{ username: user.username }}
                onClick={onClose}
                className={item}
              >
                <UserRound size={16} className="text-[var(--ob-text-muted)]" />
                Your profile
              </Link>
            )}
            <button type="button" onClick={onOpenWorkspaces} className={item}>
              <FolderKanban size={16} className="text-[var(--ob-text-muted)]" />
              Switch workspace
            </button>
            <Link to="/pricing" onClick={onClose} className={item}>
              <Sparkles size={16} className="text-[var(--ob-text-muted)]" />
              Upgrade
            </Link>
            <Link to="/settings" onClick={onClose} className={item}>
              <Settings size={16} className="text-[var(--ob-text-muted)]" />
              Settings
            </Link>
            <button type="button" onClick={() => void signOut()} className={item}>
              <LogOut size={16} className="text-[var(--ob-text-muted)]" />
              Sign out
            </button>
          </div>
        </>
      ) : (
        <p className="px-4 py-10 text-center text-xs text-[var(--ob-text-subtle)]">
          You are browsing this device. Sign in from the Sync button to load your account.
        </p>
      )}
    </Panel>
  )
}
