import { useState } from 'react'
import type { ReactNode } from 'react'
import { Check, Loader2 } from 'lucide-react'
import { useRouter } from '@tanstack/react-router'
import type { SidebarLayerApi } from '../sidebar/NativeSidebar'
import { useSidebarPanel } from '../sidebar/NativeSidebar'
import { SidebarFrame, SidebarLabel } from '../sidebar/SidebarChrome'
import { IdentityAvatar } from '../common/IdentityAvatar'
import { Identicon } from '../Identicon'
import type { AvatarStyle } from '../../lib/avatar-style'
import { avatarInitials, initialsAvatarDataUri, sanitizeAvatarStyle } from '../../lib/avatar-style'
import {
  applyProfilePatchToDetails,
  flushPendingProfilePatch,
  saveProfilePatchLocally,
} from '../../lib/local-first/profile-cache'
import { refreshShell } from '../../lib/local-first/shell-store'
import type { ProfileDetails } from '../../server/profiles'
import type { SessionUser } from '../../server/session'

const ACCENT = '#6366F1'

export function AvatarSidebar({
  open,
  onClose,
  user,
  profile,
  onProfileUpdated,
}: {
  open: boolean
  onClose: () => void
  user: SessionUser
  profile: ProfileDetails | null
  onProfileUpdated?: (details: ProfileDetails) => void
}) {
  useSidebarPanel(open, {
    key: 'avatar-style',
    width: 420,
    presentation: 'bottom',
    mobileHeight: 60,
    onClose,
    render: (api) => (
      <AvatarStyleContent
        api={api}
        user={user}
        profile={profile}
        onProfileUpdated={onProfileUpdated}
      />
    ),
  })
  return null
}

function AvatarStyleContent({
  api,
  user,
  profile,
  onProfileUpdated,
}: {
  api: SidebarLayerApi
  user: SessionUser
  profile: ProfileDetails | null
  onProfileUpdated?: (details: ProfileDetails) => void
}) {
  const router = useRouter()
  const [saving, setSaving] = useState<AvatarStyle | null>(null)
  const [error, setError] = useState<string | null>(null)
  const current = sanitizeAvatarStyle(profile?.avatarStyle) ?? 'provider'
  const displayName = profile?.displayName || user.name
  const seed = user.id || user.username || user.name || user.email || 'kylrix_user'
  const providerAvatarUrl = profile?.providerAvatarUrl ?? null
  const initialsUrl = initialsAvatarDataUri(displayName, user.username, user.email)
  const initials = avatarInitials(displayName, user.username, user.email)

  const options: Array<{
    style: AvatarStyle
    label: string
    description: string
    preview: ReactNode
  }> = [
    {
      style: 'provider',
      label: 'Provider photo',
      description: providerAvatarUrl
        ? 'Use your Google or GitHub profile picture.'
        : 'No Google or GitHub picture found. Falls back to your identicon.',
      preview: (
        <IdentityAvatar
          src={providerAvatarUrl}
          userId={user.id}
          displayName={displayName}
          username={user.username}
          email={user.email}
          size={56}
          borderRadius={18}
        />
      ),
    },
    {
      style: 'identicon',
      label: 'Identicon',
      description: 'A unique pattern made from your account.',
      preview: <Identicon seed={seed} size={56} borderRadius={18} />,
    },
    {
      style: 'initials',
      label: `Initials (${initials})`,
      description: 'Your initials on a solid color.',
      preview: (
        <img
          src={initialsUrl}
          alt=""
          className="block h-14 w-14 object-cover"
          style={{ borderRadius: 18, border: '1px solid var(--ob-border)' }}
        />
      ),
    },
  ]

  const select = async (style: AvatarStyle) => {
    if (saving || style === current) return
    setSaving(style)
    setError(null)
    try {
      const baseProfile: ProfileDetails = profile ?? {
        displayName: null,
        bio: null,
        website: null,
        banner: null,
      }
      const nextDetails = applyProfilePatchToDetails(baseProfile, { avatarStyle: style })
      onProfileUpdated?.(nextDetails)
      await saveProfilePatchLocally(user.id, { avatarStyle: style }, {
        username: user.username ?? null,
      })
      await flushPendingProfilePatch(user.id)
      void refreshShell({ force: true })
      void router.invalidate().catch(() => {})
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not update your profile picture')
    } finally {
      setSaving(null)
    }
  }

  return (
    <SidebarFrame
      icon={
        <span className="flex h-4 w-4 items-center justify-center">
          <IdentityAvatar
            src={user.image}
            userId={user.id}
            displayName={displayName}
            username={user.username}
            email={user.email}
            size={16}
            borderRadius={5}
          />
        </span>
      }
      accent={ACCENT}
      title="Profile picture"
      subtitle="Choose how others see you"
      onClose={() => api.close()}
    >
      <div className="flex flex-col gap-3">
        <SidebarLabel>Picture style</SidebarLabel>
        {options.map((option) => {
          const selected = current === option.style
          const busy = saving === option.style
          return (
            <button
              key={option.style}
              type="button"
              aria-pressed={selected}
              disabled={saving !== null}
              onClick={() => void select(option.style)}
              className={`flex w-full cursor-pointer items-center gap-3.5 rounded-2xl border-2 p-3.5 text-left transition-colors disabled:cursor-wait ${
                selected
                  ? 'border-[var(--ob-primary)] bg-[var(--ob-canvas)]'
                  : 'border-[var(--ob-border)] bg-[var(--ob-canvas)] hover:border-[var(--ob-border-strong)]'
              }`}
            >
              <span className="shrink-0">{option.preview}</span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2">
                  <span className="truncate text-sm font-black text-white">{option.label}</span>
                  {selected && !busy && <Check size={14} className="shrink-0 text-white" />}
                  {busy && <Loader2 size={14} className="shrink-0 animate-spin text-white" />}
                </span>
                <span className="mt-1 block text-xs leading-5 font-medium text-white">
                  {option.description}
                </span>
              </span>
            </button>
          )
        })}
        {error && (
          <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs leading-5 font-medium text-white">
            {error}
          </p>
        )}
        <p className="text-[11px] leading-5 font-medium text-white">
          Your choice is saved to your profile and shows on your account everywhere.
        </p>
      </div>
    </SidebarFrame>
  )
}
