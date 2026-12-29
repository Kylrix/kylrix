import { useEffect, useRef, useState } from 'react'
import { AtSign, Check, Globe, Loader2, Mail, Save, User } from 'lucide-react'
import { useRouter } from '@tanstack/react-router'
import type { SidebarLayerApi } from '../sidebar/NativeSidebar'
import { useSidebarPanel } from '../sidebar/NativeSidebar'
import {
  SidebarFrame,
  SidebarGhostButton,
  SidebarLabel,
} from '../sidebar/SidebarChrome'
import { IdentityAvatar } from '../common/IdentityAvatar'
import { ProfileBannerEditor } from './ProfileBannerEditor'
import { authClient } from '../../lib/auth-client'
import { DEFAULT_PROFILE_BANNER, sameProfileBanner } from '../../lib/profile-banner'
import type { ProfileBannerStyle } from '../../lib/profile-banner'
import {
  applyProfilePatchToDetails,
  flushPendingProfilePatch,
  saveProfilePatchLocally,
} from '../../lib/local-first/profile-cache'
import type { LocalProfilePatch } from '../../lib/local-first/profile-cache'
import type { ProfileDetails } from '../../server/profiles'
import type { SessionUser } from '../../server/session'

const ACCENT = '#6366F1'

const FIELD_INPUT =
  'h-11 w-full rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 text-sm font-medium text-white outline-none transition-all placeholder:text-[var(--ob-text-strong)] hover:border-[var(--ob-border-strong)] focus:border-[#6366F1] focus:ring-2 focus:ring-[#6366F1]/20'

export function ProfileSidebar({
  open,
  onClose,
  user,
  profile,
  onBannerPreview,
  onProfileUpdated,
}: {
  open: boolean
  onClose: () => void
  user: SessionUser
  profile: ProfileDetails | null
  onBannerPreview?: (banner: ProfileBannerStyle | null) => void
  onProfileUpdated?: (details: ProfileDetails) => void
}) {
  useSidebarPanel(open, {
    key: 'profile-edit',
    width: 460,
    presentation: 'bottom',
    mobileHeight: 76,
    onClose,
    render: (api) => (
      <ProfileEditContent
        api={api}
        user={user}
        profile={profile}
        onBannerPreview={onBannerPreview}
        onProfileUpdated={onProfileUpdated}
      />
    ),
  })
  return null
}

function ProfileEditContent({
  api,
  user,
  profile,
  onBannerPreview,
  onProfileUpdated,
}: {
  api: SidebarLayerApi
  user: SessionUser
  profile: ProfileDetails | null
  onBannerPreview?: (banner: ProfileBannerStyle | null) => void
  onProfileUpdated?: (details: ProfileDetails) => void
}) {
  const router = useRouter()
  const [name, setName] = useState(user.name)
  const [username, setUsername] = useState(user.username ?? '')
  const [bio, setBio] = useState(profile?.bio ?? '')
  const [website, setWebsite] = useState(profile?.website ?? '')
  const [banner, setBanner] = useState<ProfileBannerStyle>(
    profile?.banner ?? DEFAULT_PROFILE_BANNER,
  )
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const closeTimer = useRef<number | null>(null)
  const busyRef = useRef(false)
  const onBannerPreviewRef = useRef(onBannerPreview)
  onBannerPreviewRef.current = onBannerPreview

  useEffect(() => {
    return () => {
      if (closeTimer.current !== null) window.clearTimeout(closeTimer.current)
      onBannerPreviewRef.current?.(null)
    }
  }, [])

  useEffect(() => {
    void flushPendingProfilePatch(user.id)
  }, [user.id])

  const accountChanged = name.trim() !== user.name || username.trim() !== (user.username ?? '')
  const bannerChanged = !sameProfileBanner(banner, profile?.banner ?? DEFAULT_PROFILE_BANNER)
  const detailsChanged =
    bio.trim() !== (profile?.bio ?? '') ||
    website.trim() !== (profile?.website ?? '') ||
    name.trim() !== (profile?.displayName ?? user.name) ||
    bannerChanged
  const dirty = accountChanged || detailsChanged

  const markDirty = () => {
    setSaved(false)
    setError(null)
  }

  const save = async (event: React.FormEvent) => {
    event.preventDefault()
    if (busyRef.current || !dirty || !name.trim()) return
    busyRef.current = true
    setBusy(true)
    setError(null)
    setSaved(false)
    try {
      if (accountChanged) {
        const payload: { name?: string; username?: string } = {}
        if (name.trim() !== user.name) payload.name = name.trim()
        const nextUsername = username.trim()
        if (nextUsername && nextUsername !== (user.username ?? '')) {
          payload.username = nextUsername
        }
        if (Object.keys(payload).length > 0) {
          const result = await authClient.updateUser(payload)
          if (result.error) {
            setError(result.error.message || 'Could not update your profile')
            setBusy(false)
            return
          }
        }
      }
      if (detailsChanged) {
        const payload: LocalProfilePatch = {
          displayName: name.trim(),
          bio: bio.trim(),
          website: website.trim(),
        }
        if (bannerChanged) payload.banner = banner
        const baseProfile: ProfileDetails = profile ?? {
          displayName: null,
          bio: null,
          website: null,
          banner: null,
        }
        const nextDetails = applyProfilePatchToDetails(baseProfile, payload)
        onProfileUpdated?.(nextDetails)
        onBannerPreview?.(null)
        await saveProfilePatchLocally(user.id, payload, {
          username: username.trim() || user.username || null,
        })
        void flushPendingProfilePatch(user.id)
      }
      if (accountChanged) void router.invalidate().catch(() => {})
      setSaved(true)
      closeTimer.current = window.setTimeout(() => api.close(), 550)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not update your profile')
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }

  return (
    <SidebarFrame
      icon={<User size={15} />}
      accent={ACCENT}
      title="Edit profile"
      subtitle="Update how others see you"
      onClose={() => {
        onBannerPreview?.(null)
        api.close()
      }}
      footer={
        <div className="flex items-center gap-2">
          <SidebarGhostButton
            onClick={() => {
              onBannerPreview?.(null)
              api.close()
            }}
            disabled={busy}
            className="flex-1"
          >
            Cancel
          </SidebarGhostButton>
          <button
            type="submit"
            form="profile-edit-form"
            disabled={busy || !dirty || !name.trim()}
            className="inline-flex h-10 flex-[1.4] cursor-pointer items-center justify-center gap-2 rounded-xl px-4 text-xs font-extrabold text-white transition-all hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
            style={{ backgroundColor: ACCENT }}
          >
            {busy ? (
              <Loader2 size={14} className="animate-spin" />
            ) : saved ? (
              <Check size={14} />
            ) : (
              <Save size={14} />
            )}
            {busy ? 'Saving…' : saved ? 'Saved' : 'Save profile'}
          </button>
        </div>
      }
    >
      <form id="profile-edit-form" onSubmit={(event) => void save(event)} className="flex flex-col gap-4">
        <div className="flex items-center gap-3.5 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-3.5">
          <IdentityAvatar
            src={user.image}
            userId={user.id}
            displayName={profile?.displayName ?? user.name}
            username={user.username}
            email={user.email}
            size={58}
            borderRadius={18}
          />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-black text-white">
              {profile?.displayName || name || user.name || user.username || 'Your profile'}
            </p>
            <p className="mt-0.5 truncate text-xs font-medium text-white">
              {user.username ? `@${user.username}` : 'No username yet'}
            </p>
            <p className="mt-1 inline-flex items-center gap-1 text-[10px] font-bold text-white">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              Visible on your public profile
            </p>
          </div>
        </div>

        <ProfileBannerEditor
          value={banner}
          onChange={(next) => {
            setBanner(next)
            markDirty()
            onBannerPreview?.(next)
          }}
        />

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1.5">
            <SidebarLabel>Display name</SidebarLabel>
            <input
              value={name}
              onChange={(event) => {
                setName(event.target.value)
                markDirty()
              }}
              placeholder="Your name"
              maxLength={120}
              autoComplete="name"
              className={FIELD_INPUT}
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <SidebarLabel>Username</SidebarLabel>
            <div className="relative">
              <AtSign
                size={14}
                className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-white"
              />
              <input
                value={username}
                onChange={(event) => {
                  setUsername(event.target.value)
                  markDirty()
                }}
                placeholder="yourhandle"
                maxLength={32}
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                className={`${FIELD_INPUT} pl-8`}
              />
            </div>
          </label>
        </div>

        <label className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <SidebarLabel>Bio</SidebarLabel>
            <span className="font-mono text-[10px] text-white">{bio.length}/500</span>
          </div>
          <textarea
            value={bio}
            onChange={(event) => {
              setBio(event.target.value)
              markDirty()
            }}
            placeholder="A short line about you, shown on your public profile"
            maxLength={500}
            rows={4}
            className="w-full resize-y rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 py-3 text-sm leading-6 font-medium text-white outline-none transition-all placeholder:text-[var(--ob-text-strong)] hover:border-[var(--ob-border-strong)] focus:border-[#6366F1] focus:ring-2 focus:ring-[#6366F1]/20"
          />
        </label>

        <label className="flex flex-col gap-1.5">
          <SidebarLabel>Website</SidebarLabel>
          <div className="relative">
            <Globe
              size={14}
              className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-white"
            />
            <input
              value={website}
              onChange={(event) => {
                setWebsite(event.target.value)
                markDirty()
              }}
              placeholder="https://example.com"
              maxLength={300}
              inputMode="url"
              autoCapitalize="none"
              spellCheck={false}
              className={`${FIELD_INPUT} pl-8`}
            />
          </div>
          <span className="text-[11px] leading-4 font-medium text-white">
            Shown as a clickable link on your public profile.
          </span>
        </label>

        <div className="flex items-center gap-3 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3.5 py-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] text-white">
            <Mail size={15} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-mono font-bold tracking-widest text-white uppercase">
              Email
            </p>
            <p className="mt-0.5 truncate text-xs font-semibold text-white">{user.email}</p>
          </div>
          <span className="shrink-0 rounded-full border border-[var(--ob-border)] bg-[var(--ob-surface)] px-2 py-0.5 text-[9px] font-bold tracking-wide text-white uppercase">
            Private
          </span>
        </div>

        {error && (
          <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs leading-5 font-medium text-white">
            {error}
          </p>
        )}

        {user.username && (
          <a
            href={`/u/${encodeURIComponent(user.username)}`}
            className="inline-flex items-center gap-1.5 self-start text-[11px] font-bold text-white underline-offset-2 transition-colors hover:text-white hover:underline"
          >
            View public profile
          </a>
        )}
      </form>
    </SidebarFrame>
  )
}
