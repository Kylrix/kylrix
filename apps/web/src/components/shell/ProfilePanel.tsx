import { useRouter, Link } from '@tanstack/react-router'
import {
  FolderKanban,
  LogOut,
  Settings,
  Sparkles,
  UserRound,
} from 'lucide-react'
import type { SidebarLayerApi } from '../sidebar/NativeSidebar'
import { useSidebarPanel } from '../sidebar/NativeSidebar'
import { SidebarFrame } from '../sidebar/SidebarChrome'
import { authClient } from '../../lib/auth-client'
import type { SessionUser } from '../../server/session'

function ProfilePanelContent({
  api,
  user,
  onOpenWorkspaces,
}: {
  api: SidebarLayerApi
  user: SessionUser | null
  onOpenWorkspaces: () => void
}) {
  const router = useRouter()
  const initial = user ? (user.name || user.email).trim().charAt(0).toUpperCase() : ''

  const signOut = async () => {
    api.close()
    await authClient.signOut()
    await router.invalidate()
    await router.navigate({ to: '/' })
  }

  const item =
    'flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-white/75 transition-colors hover:bg-white/[0.06] hover:text-white'

  return (
    <SidebarFrame
      icon={<UserRound size={15} />}
      accent="#6366F1"
      title="Account"
      onClose={() => api.close()}
    >
      {user ? (
        <>
          <div className="flex items-center gap-3 border-b border-white/5 px-4 py-4">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full border border-white/10 bg-white/[0.04] text-base font-bold text-white">
              {user.image ? (
                <img src={user.image} alt="" className="h-full w-full object-cover" />
              ) : (
                initial || <UserRound size={18} />
              )}
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-white">{user.name || 'Signed in'}</p>
              <p className="truncate text-xs text-white/45">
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
                onClick={() => api.close()}
                className={item}
              >
                <UserRound size={16} className="text-white/40" />
                Your profile
              </Link>
            )}
            <button type="button" onClick={onOpenWorkspaces} className={item}>
              <FolderKanban size={16} className="text-white/40" />
              Switch workspace
            </button>
            <Link to="/pricing" onClick={() => api.close()} className={item}>
              <Sparkles size={16} className="text-white/40" />
              Upgrade
            </Link>
            <Link to="/settings" onClick={() => api.close()} className={item}>
              <Settings size={16} className="text-white/40" />
              Settings
            </Link>
            <button type="button" onClick={() => void signOut()} className={item}>
              <LogOut size={16} className="text-white/40" />
              Sign out
            </button>
          </div>
        </>
      ) : (
        <p className="px-4 py-10 text-center text-xs text-white/35">
          You are browsing this device. Sign in from the Sync button to load your account.
        </p>
      )}
    </SidebarFrame>
  )
}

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
  useSidebarPanel(open, {
    key: 'profile',
    width: 360,
    render: (api) => (
      <ProfilePanelContent
        api={{
          ...api,
          close: (result) => {
            api.close(result)
            onClose()
          },
        }}
        user={user}
        onOpenWorkspaces={onOpenWorkspaces}
      />
    ),
  })
  return null
}
