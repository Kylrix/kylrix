import { useEffect, useState } from 'react'
import { Link } from '@tanstack/react-router'
import {
  Check,
  Copy,
  FolderKanban,
  LogOut,
  Settings,
  Sparkles,
  Users,
  X,
} from 'lucide-react'
import type { SidebarLayerApi } from '../sidebar/NativeSidebar'
import { useSidebarPanel } from '../sidebar/NativeSidebar'
import { IdentityAvatar } from '../common/IdentityAvatar'
import { AccountSwitcher } from '../settings/AccountSwitcher'
import { signOutAndReset } from '../../lib/multi-account'
import { getBillingStatus } from '../../server/billing'
import type { BillingStatus } from '../../server/billing'
import { getMyProfileDetails } from '../../server/profiles'
import type { SessionUser } from '../../server/session'

const TIER_LABELS: Partial<Record<string, string>> = {
  FREE: 'Free',
  CONTRIBUTOR: 'Contributor',
  PRO: 'Pro',
  TEAMS: 'Teams',
  ORG: 'Organization',
  LIFETIME: 'Lifetime',
}

function ProfilePanelContent({
  api,
  user,
  onOpenWorkspaces,
}: {
  api: SidebarLayerApi
  user: SessionUser | null
  onOpenWorkspaces: () => void
}) {
  const [profile, setProfile] = useState<{ displayName: string | null } | null>(null)
  const [billing, setBilling] = useState<BillingStatus | null>(null)
  const [originHost, setOriginHost] = useState('')
  const [copyState, setCopyState] = useState<'copied-username' | 'copied-referral' | null>(null)

  useEffect(() => {
    setOriginHost(window.location.host)
  }, [])

  useEffect(() => {
    if (!user) return
    const state = { cancelled: false }
    void Promise.allSettled([getMyProfileDetails(), getBillingStatus()]).then((results) => {
      if (state.cancelled) return
      const details = results[0].status === 'fulfilled' ? results[0].value : null
      const status = results[1].status === 'fulfilled' ? results[1].value : null
      setProfile(details)
      setBilling(status)
    })
    return () => {
      state.cancelled = true
    }
  }, [user])

  if (!user) {
    return (
      <div className="flex h-full min-h-0 w-full flex-col bg-[#161412] p-4 text-white">
        <p className="px-4 py-10 text-center text-xs text-white/35">
          Sign in from the Sync button to load your account.
        </p>
      </div>
    )
  }

  const username = user.username?.replace(/^@+/, '') || ''
  const profileDisplayName = profile?.displayName || user.name || ''
  const primaryHandle = username ? `@${username}` : profileDisplayName || 'Account'
  const tier = billing?.tier ?? 'FREE'
  const isPro = tier !== 'FREE'
  const referralCode = username ? `u_${username}` : `id_${user.id}`
  const referralDisplay = `${originHost}/?ref=${referralCode}`

  const copyHandle = async () => {
    try {
      await navigator.clipboard.writeText(primaryHandle)
      setCopyState('copied-username')
      window.setTimeout(() => {
        setCopyState((current) => (current === 'copied-username' ? null : current))
      }, 1500)
    } catch {
      /* clipboard unavailable */
    }
  }

  const copyReferral = async () => {
    const link = `${window.location.origin}/?ref=${referralCode}`
    try {
      await navigator.clipboard.writeText(link)
      setCopyState('copied-referral')
      window.setTimeout(() => {
        setCopyState((current) => (current === 'copied-referral' ? null : current))
      }, 1500)
    } catch {
      /* clipboard unavailable */
    }
  }

  const signOut = async () => {
    api.close()
    await signOutAndReset()
  }

  const actionClass =
    'flex min-h-[46px] w-full min-w-0 items-center gap-2 overflow-hidden rounded-2xl border px-4 py-2.5 text-[0.86rem] font-extrabold transition-colors'

  return (
    <div className="flex h-full min-h-0 w-full flex-col overflow-y-auto overflow-x-hidden bg-[#161412] p-4 text-white">
      <div className="flex w-full min-w-0 flex-col gap-4">
        <div className="flex w-full min-w-0 items-center justify-between gap-4 rounded-[20px] border border-white/[0.08] bg-white/[0.03] px-[18px] py-[14px]">
          <span className="grid shrink-0 place-items-center">
            <IdentityAvatar
              src={user.image}
              userId={user.id}
              displayName={user.name}
              username={username}
              email={user.email}
              size={48}
              pro={isPro}
              fallback={(username || profileDisplayName || 'U')[0].toUpperCase()}
            />
          </span>

          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <button
              type="button"
              onClick={() => void copyHandle()}
              title="Click to copy handle"
              className="flex min-w-0 max-w-full items-center gap-2 bg-transparent p-0 text-left"
            >
              <span className="min-w-0 flex-1 truncate text-[0.98rem] font-black leading-tight text-white [font-family:var(--font-display)] hover:text-[#818CF8]">
                {primaryHandle}
              </span>
              <span
                className={`shrink-0 rounded-md p-0.5 ${
                  copyState === 'copied-username'
                    ? 'bg-emerald-500/15 text-[#10B981]'
                    : 'text-white/35'
                }`}
              >
                {copyState === 'copied-username' ? <Check size={13} /> : <Copy size={13} />}
              </span>
            </button>

            <div className="flex min-w-0 max-w-full items-center gap-2 overflow-hidden">
              <span className="shrink-0 rounded-full bg-[#6366F1]/15 px-2.5 py-0.5 font-mono text-[9px] font-black uppercase leading-tight tracking-[0.06em] text-[#6366F1]">
                {`${(TIER_LABELS[tier] ?? tier).toUpperCase()} PLAN`}
              </span>
              {username && profileDisplayName && profileDisplayName !== username && (
                <span className="min-w-0 flex-1 truncate text-[11.5px] leading-tight text-white/50">
                  {profileDisplayName}
                </span>
              )}
              {!username && (
                <Link
                  to="/settings"
                  search={{ tab: 'general' }}
                  onClick={() => api.close()}
                  className="flex shrink-0 items-center gap-1 rounded-lg bg-[#6366F1]/20 px-2.5 py-0.5 text-[10px] font-bold leading-tight text-[#818CF8]"
                >
                  <Sparkles size={10} />
                  Claim @name
                </Link>
              )}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {username && (
              <Link
                to="/u/$username"
                params={{ username }}
                onClick={() => api.close()}
                title="View your profile"
                aria-label="View your profile"
                className="grid h-[30px] w-[30px] shrink-0 place-items-center rounded-full border border-[#6366F1]/25 bg-[#6366F1]/12 text-[#6366F1] transition-colors hover:bg-[#6366F1]/25 hover:text-white"
              >
                <Users size={14} />
              </Link>
            )}
            <button
              type="button"
              onClick={() => api.close()}
              aria-label="Close profile"
              className="grid h-[30px] w-[30px] shrink-0 place-items-center rounded-full border border-white/[0.06] bg-white/5 text-white/60 transition-colors hover:bg-white/10 hover:text-white"
            >
              <X size={15} />
            </button>
          </div>
        </div>

        <div className="flex w-full min-w-0 flex-col gap-3 rounded-[20px] border border-white/[0.08] bg-white/[0.03] px-[18px] py-4">
          <div className="flex min-w-0 items-center justify-between gap-2 px-0.5">
            <span className="flex min-w-0 flex-1 items-center gap-1.5 overflow-hidden font-mono text-[11px] font-black uppercase leading-tight tracking-[0.08em] text-white/65">
              <Users size={13} color="var(--ob-tone-emerald)" className="shrink-0" />
              <span className="truncate">Referral Link</span>
            </span>
            <span className="shrink-0 rounded-md border border-emerald-500/20 bg-emerald-500/12 px-1.5 py-0.5 font-mono text-[9.5px] font-extrabold leading-tight text-[#10B981]">
              Invite
            </span>
          </div>

          <div className="flex min-w-0 max-w-full items-center gap-3 overflow-hidden rounded-[14px] border border-white/[0.06] bg-[var(--ob-inset)] px-3.5 py-2.5">
            <span className="min-w-0 flex-1 select-all truncate font-mono text-[11.5px] leading-snug text-white/90">
              {referralDisplay}
            </span>
            <button
              type="button"
              onClick={() => void copyReferral()}
              className={`flex shrink-0 items-center gap-1 rounded-[9px] px-2.5 py-1.5 text-[11.5rem] font-black leading-tight text-white transition-colors ${
                copyState === 'copied-referral'
                  ? 'bg-[#10B981]'
                  : 'bg-[#6366F1] hover:bg-[#5254E8]'
              }`}
              style={{ fontSize: '11.5px' }}
            >
              {copyState === 'copied-referral' ? <Check size={12} /> : <Copy size={12} />}
              <span>{copyState === 'copied-referral' ? 'Copied' : 'Copy'}</span>
            </button>
          </div>
        </div>

        <div
          className="flex w-full min-w-0 flex-col gap-3 rounded-[20px] border border-white/[0.08] bg-white/[0.03] px-[18px] py-4"
          style={{
            '--ob-canvas': '#0f0d0c',
            '--ob-surface': '#1a1716',
            '--ob-border': 'rgba(255,255,255,0.08)',
            '--ob-border-strong': 'rgba(255,255,255,0.18)',
            '--ob-text': '#F5F5F4',
            '--ob-text-strong': '#FFFFFF',
            '--ob-text-muted': 'rgba(255,255,255,0.55)',
            '--ob-text-subtle': 'rgba(255,255,255,0.35)',
          } as React.CSSProperties}
        >
          <span className="flex min-w-0 items-center gap-1.5 px-0.5 font-mono text-[11px] font-black uppercase leading-tight tracking-[0.08em] text-white/65">
            <Users size={13} className="shrink-0" />
            <span className="truncate">Accounts</span>
          </span>
          <AccountSwitcher compact />
        </div>

        <div className="flex w-full min-w-0 flex-col gap-3 pt-0.5">
          <button
            type="button"
            onClick={onOpenWorkspaces}
            className={`${actionClass} border-white/[0.08] bg-white/[0.03] text-white hover:bg-white/[0.07]`}
          >
            <FolderKanban size={15} className="shrink-0" />
            <span className="min-w-0 truncate leading-tight">Switch workspace</span>
          </button>

          <Link
            to="/settings"
            onClick={() => api.close()}
            className={`${actionClass} border-white/[0.08] bg-white/[0.03] text-white hover:bg-white/[0.07]`}
          >
            <Settings size={15} className="shrink-0" />
            <span className="min-w-0 truncate leading-tight">Settings</span>
          </Link>

          {!isPro && (
            <Link
              to="/pricing"
              onClick={() => api.close()}
              className={`${actionClass} min-h-[44px] border-[#6366F1]/22 bg-[#6366F1]/[0.08] text-[#6366F1] hover:bg-[#6366F1]/15`}
            >
              <Sparkles size={14} className="shrink-0" />
              <span className="min-w-0 truncate leading-tight">Sync</span>
            </Link>
          )}

          <button
            type="button"
            onClick={() => void signOut()}
            className={`${actionClass} border-[#FF4D4D]/14 bg-[#FF4D4D]/[0.06] text-[#FF4D4D] hover:bg-[#FF4D4D]/12`}
          >
            <LogOut size={15} className="shrink-0" />
            <span className="min-w-0 truncate leading-tight">Sign out</span>
          </button>
        </div>
      </div>
    </div>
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
    width: 380,
    presentation: 'top',
    mobileHeight: 58,
    onClose,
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
