// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'
import type { ProfileDetails } from '../../server/profiles'
import type { SessionUser } from '../../server/session'
import { DEFAULT_PROFILE_BANNER, PROFILE_BANNER_PRESETS } from '../../lib/profile-banner'
import type { ProfileBannerStyle } from '../../lib/profile-banner'
import type { LocalProfilePatch } from '../../lib/local-first/profile-cache'

const mocks = vi.hoisted(() => ({
  panelConfig: null as null | {
    key: string
    width: number
    presentation: string
    mobileHeight: number
    onClose: () => void
    render: (api: { close: () => void }) => ReactNode
  },
  api: { close: vi.fn() },
  updateUser: vi.fn(),
  invalidate: vi.fn(),
  applyProfilePatchToDetails: vi.fn(),
  flushPendingProfilePatch: vi.fn(),
  saveProfilePatchLocally: vi.fn(),
  onBannerPreview: vi.fn(),
  onProfileUpdated: vi.fn(),
}))

vi.mock('../sidebar/NativeSidebar', () => ({
  useSidebarPanel: (_open: boolean, config: NonNullable<typeof mocks.panelConfig>) => {
    mocks.panelConfig = config
  },
}))

vi.mock('@tanstack/react-router', () => ({
  useRouter: () => ({ invalidate: mocks.invalidate }),
}))

vi.mock('../../lib/auth-client', () => ({
  authClient: { updateUser: mocks.updateUser },
}))

vi.mock('../../lib/local-first/profile-cache', () => ({
  applyProfilePatchToDetails: mocks.applyProfilePatchToDetails,
  flushPendingProfilePatch: mocks.flushPendingProfilePatch,
  saveProfilePatchLocally: mocks.saveProfilePatchLocally,
}))

import { ProfileSidebar } from './ProfileSidebar'

const baseUser: SessionUser = {
  id: 'user-1',
  name: 'Alice',
  email: 'alice@example.com',
  username: 'alice',
  image: null,
  emailVerified: true,
}

const baseProfile: ProfileDetails = {
  displayName: 'Alice Profile',
  bio: 'Hello',
  website: 'https://alice.dev',
  banner: DEFAULT_PROFILE_BANNER,
}

const accountProfile: ProfileDetails = {
  displayName: 'Alice',
  bio: '',
  website: '',
  banner: null,
}

const sunsetBanner = PROFILE_BANNER_PRESETS.find(
  (preset) => preset.name === 'Sunset',
)!.style

const flush = async (ticks = 4) => {
  await act(async () => {
    for (let index = 0; index < ticks; index += 1) await Promise.resolve()
  })
}

const createDeferred = <T,>() => {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

type SidebarProps = {
  user: SessionUser
  profile: ProfileDetails | null
  onBannerPreview?: (banner: ProfileBannerStyle | null) => void
  onProfileUpdated?: (details: ProfileDetails) => void
}

const renderSidebar = (props: Partial<SidebarProps> = {}) => {
  const onClose = vi.fn()
  const merged: SidebarProps = {
    user: baseUser,
    profile: baseProfile,
    onBannerPreview: mocks.onBannerPreview,
    onProfileUpdated: mocks.onProfileUpdated,
    ...props,
  }
  const outer = render(<ProfileSidebar open onClose={onClose} {...merged} />)
  const panel = mocks.panelConfig!
  const content = render(<>{panel.render(mocks.api)}</>)
  return {
    outer,
    content,
    panel,
    onClose,
    rerender(next: Partial<SidebarProps>) {
      const nextMerged = { ...merged, ...next }
      outer.rerender(<ProfileSidebar open onClose={onClose} {...nextMerged} />)
      const nextPanel = mocks.panelConfig!
      content.rerender(<>{nextPanel.render(mocks.api)}</>)
      return nextPanel
    },
    unmount() {
      content.unmount()
      outer.unmount()
    },
  }
}

const submitForm = () => {
  fireEvent.submit(document.getElementById('profile-edit-form')!)
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.panelConfig = null
  mocks.updateUser.mockReset()
  mocks.updateUser.mockResolvedValue({ error: null })
  mocks.invalidate.mockReset()
  mocks.invalidate.mockResolvedValue(undefined)
  mocks.applyProfilePatchToDetails.mockReset()
  mocks.applyProfilePatchToDetails.mockImplementation(
    (base: ProfileDetails, patch: LocalProfilePatch) => ({ ...base, ...patch }),
  )
  mocks.flushPendingProfilePatch.mockReset()
  mocks.flushPendingProfilePatch.mockResolvedValue(undefined)
  mocks.saveProfilePatchLocally.mockReset()
  mocks.saveProfilePatchLocally.mockResolvedValue(null)
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('ProfileSidebar', () => {
  it('configures the panel, renders profile details, and falls back across display names', () => {
    const first = renderSidebar()
    expect(mocks.panelConfig).toMatchObject({
      key: 'profile-edit',
      width: 460,
      presentation: 'bottom',
      mobileHeight: 76,
    })
    expect(screen.getByText('Edit profile')).toBeInTheDocument()
    expect(screen.getByText('Update how others see you')).toBeInTheDocument()
    expect(screen.getByText('Alice Profile')).toBeInTheDocument()
    expect(screen.getByText('@alice')).toBeInTheDocument()
    expect(screen.getByText('View public profile')).toHaveAttribute('href', '/u/alice')
    expect(screen.getByPlaceholderText('Your name')).toHaveValue('Alice')
    expect(screen.getByPlaceholderText('yourhandle')).toHaveValue('alice')
    expect(
      screen.getByPlaceholderText('A short line about you, shown on your public profile'),
    ).toHaveValue('Hello')
    expect(screen.getByPlaceholderText('https://example.com')).toHaveValue(
      'https://alice.dev',
    )
    expect(screen.getByText('5/500')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(mocks.onBannerPreview).toHaveBeenCalledWith(null)
    expect(mocks.api.close).toHaveBeenCalledTimes(1)
    expect(mocks.flushPendingProfilePatch).toHaveBeenCalledWith('user-1')
    first.unmount()

    mocks.api.close.mockClear()
    mocks.onBannerPreview.mockClear()
    const second = renderSidebar({ profile: null })
    expect(screen.getByText('Alice')).toBeInTheDocument()
    fireEvent.change(screen.getByPlaceholderText('Your name'), { target: { value: '' } })
    expect(screen.getByText('Alice')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(mocks.onBannerPreview).toHaveBeenCalledWith(null)
    expect(mocks.api.close).toHaveBeenCalledTimes(1)
    second.unmount()

    const third = renderSidebar({
      profile: null,
      user: { ...baseUser, name: '', username: 'handle' },
    })
    expect(screen.getByText('handle')).toBeInTheDocument()
    expect(screen.getByText('@handle')).toBeInTheDocument()
    third.unmount()

    const fourth = renderSidebar({
      profile: null,
      user: { ...baseUser, name: '', username: null },
    })
    expect(screen.getByText('Your profile')).toBeInTheDocument()
    expect(screen.getByText('No username yet')).toBeInTheDocument()
    expect(screen.queryByText('View public profile')).not.toBeInTheDocument()
    fourth.unmount()
  })

  it('saves account and detail changes, guards duplicates, and closes after a delay', async () => {
    const profile: ProfileDetails = { ...baseProfile, displayName: 'Alice' }
    const view = renderSidebar({ profile })
    mocks.flushPendingProfilePatch.mockClear()

    submitForm()
    expect(mocks.updateUser).not.toHaveBeenCalled()
    expect(mocks.saveProfilePatchLocally).not.toHaveBeenCalled()

    fireEvent.change(screen.getByPlaceholderText('Your name'), {
      target: { value: '  Alicia  ' },
    })
    fireEvent.change(screen.getByPlaceholderText('yourhandle'), {
      target: { value: '  alicia  ' },
    })
    fireEvent.change(
      screen.getByPlaceholderText('A short line about you, shown on your public profile'),
      { target: { value: '  New bio  ' } },
    )
    fireEvent.change(screen.getByPlaceholderText('https://example.com'), {
      target: { value: '  https://new.dev  ' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Sunset banner' }))
    expect(mocks.onBannerPreview).toHaveBeenCalledWith(sunsetBanner)

    const pendingUpdate = createDeferred<{ error: null }>()
    mocks.updateUser.mockReturnValueOnce(pendingUpdate.promise)
    act(() => {
      submitForm()
      submitForm()
    })
    expect(mocks.updateUser).toHaveBeenCalledTimes(1)
    expect(mocks.updateUser).toHaveBeenCalledWith({
      name: 'Alicia',
      username: 'alicia',
    })
    expect(screen.getByRole('button', { name: 'Saving…' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled()

    await act(async () => {
      pendingUpdate.resolve({ error: null })
      await Promise.resolve()
      await Promise.resolve()
      await Promise.resolve()
      await Promise.resolve()
    })

    const payload = {
      displayName: 'Alicia',
      bio: 'New bio',
      website: 'https://new.dev',
      banner: sunsetBanner,
    }
    expect(mocks.applyProfilePatchToDetails).toHaveBeenCalledWith(profile, payload)
    expect(mocks.onProfileUpdated).toHaveBeenCalledWith(
      expect.objectContaining({ displayName: 'Alicia', bio: 'New bio' }),
    )
    expect(mocks.onBannerPreview).toHaveBeenLastCalledWith(null)
    expect(mocks.saveProfilePatchLocally).toHaveBeenCalledWith('user-1', payload, {
      username: 'alicia',
    })
    expect(mocks.flushPendingProfilePatch).toHaveBeenCalledWith('user-1')
    expect(mocks.invalidate).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: 'Saved' })).toBeEnabled()

    act(() => {
      vi.advanceTimersByTime(550)
    })
    expect(mocks.api.close).toHaveBeenCalledTimes(1)
    view.unmount()
  })

  it('handles account-only changes, emptied usernames, and invalid actions', async () => {
    const first = renderSidebar({ profile: accountProfile })
    mocks.flushPendingProfilePatch.mockClear()
    submitForm()
    expect(mocks.updateUser).not.toHaveBeenCalled()

    fireEvent.change(screen.getByPlaceholderText('https://example.com'), {
      target: { value: 'https://website-only.dev' },
    })
    expect(screen.getByRole('button', { name: 'Save profile' })).toBeEnabled()
    fireEvent.change(screen.getByPlaceholderText('https://example.com'), {
      target: { value: '' },
    })
    expect(screen.getByRole('button', { name: 'Save profile' })).toBeDisabled()
    first.unmount()

    const invalidateReject = Promise.reject(new Error('invalidate failed'))
    invalidateReject.catch(() => undefined)
    mocks.invalidate.mockReturnValueOnce(invalidateReject)

    const second = renderSidebar({ profile: accountProfile })
    fireEvent.change(screen.getByPlaceholderText('yourhandle'), {
      target: { value: '  alicia  ' },
    })
    await act(async () => {
      submitForm()
      await Promise.resolve()
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(mocks.updateUser).toHaveBeenCalledWith({ username: 'alicia' })
    expect(mocks.saveProfilePatchLocally).not.toHaveBeenCalled()
    expect(mocks.invalidate).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: 'Saved' })).toBeEnabled()
    second.unmount()

    mocks.invalidate.mockClear()
    mocks.updateUser.mockClear()
    const third = renderSidebar({ profile: accountProfile })
    fireEvent.change(screen.getByPlaceholderText('yourhandle'), {
      target: { value: '' },
    })
    fireEvent.change(
      screen.getByPlaceholderText('A short line about you, shown on your public profile'),
      { target: { value: 'Keep username' } },
    )
    await act(async () => {
      submitForm()
      await Promise.resolve()
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(mocks.updateUser).not.toHaveBeenCalled()
    expect(mocks.saveProfilePatchLocally).toHaveBeenCalledWith(
      'user-1',
      { displayName: 'Alice', bio: 'Keep username', website: '' },
      { username: 'alice' },
    )
    expect(mocks.invalidate).toHaveBeenCalledTimes(1)
    third.unmount()

    mocks.updateUser.mockClear()
    mocks.saveProfilePatchLocally.mockClear()
    const fourth = renderSidebar({
      profile: { ...accountProfile, displayName: 'Alicia' },
    })
    fireEvent.change(screen.getByPlaceholderText('Your name'), {
      target: { value: 'Alicia' },
    })
    await act(async () => {
      submitForm()
      await Promise.resolve()
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(mocks.updateUser).toHaveBeenCalledWith({ name: 'Alicia' })
    expect(mocks.saveProfilePatchLocally).not.toHaveBeenCalled()
    fourth.unmount()

    mocks.updateUser.mockClear()
    mocks.saveProfilePatchLocally.mockClear()
    const fifth = renderSidebar({
      profile: accountProfile,
      user: { ...baseUser, username: null },
    })
    fireEvent.change(screen.getByPlaceholderText('yourhandle'), {
      target: { value: 'newhandle' },
    })
    await act(async () => {
      submitForm()
      await Promise.resolve()
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(mocks.updateUser).toHaveBeenCalledWith({ username: 'newhandle' })
    fifth.unmount()
  })

  it('saves details with a missing profile and fallback username', async () => {
    const view = renderSidebar({
      profile: null,
      user: { ...baseUser, username: null },
    })
    fireEvent.change(
      screen.getByPlaceholderText('A short line about you, shown on your public profile'),
      { target: { value: '  New bio  ' } },
    )
    fireEvent.change(screen.getByPlaceholderText('Your name'), {
      target: { value: '   ' },
    })
    submitForm()
    expect(mocks.updateUser).not.toHaveBeenCalled()
    expect(mocks.saveProfilePatchLocally).not.toHaveBeenCalled()

    fireEvent.change(screen.getByPlaceholderText('Your name'), {
      target: { value: 'Alice' },
    })
    await act(async () => {
      submitForm()
      await Promise.resolve()
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(mocks.updateUser).not.toHaveBeenCalled()
    expect(mocks.invalidate).not.toHaveBeenCalled()
    expect(mocks.applyProfilePatchToDetails).toHaveBeenCalledWith(
      { displayName: null, bio: null, website: null, banner: null },
      { displayName: 'Alice', bio: 'New bio', website: '' },
    )
    expect(mocks.saveProfilePatchLocally).toHaveBeenCalledWith(
      'user-1',
      { displayName: 'Alice', bio: 'New bio', website: '' },
      { username: null },
    )
    expect(mocks.onProfileUpdated).toHaveBeenCalledWith(
      expect.objectContaining({ displayName: 'Alice', bio: 'New bio' }),
    )
    view.unmount()
  })

  it('covers name-difference and banner-only details changes', async () => {
    const first = renderSidebar({
      profile: { displayName: 'Someone Else', bio: '', website: '', banner: null },
    })
    await act(async () => {
      submitForm()
      await Promise.resolve()
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(mocks.saveProfilePatchLocally).toHaveBeenCalledWith(
      'user-1',
      { displayName: 'Alice', bio: '', website: '' },
      { username: 'alice' },
    )
    expect(mocks.updateUser).not.toHaveBeenCalled()
    first.unmount()

    mocks.saveProfilePatchLocally.mockClear()
    const second = renderSidebar({
      profile: {
        displayName: 'Alice',
        bio: '',
        website: '',
        banner: DEFAULT_PROFILE_BANNER,
      },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Ocean banner' }))
    await act(async () => {
      submitForm()
      await Promise.resolve()
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(mocks.saveProfilePatchLocally).toHaveBeenCalledWith(
      'user-1',
      {
        displayName: 'Alice',
        bio: '',
        website: '',
        banner: PROFILE_BANNER_PRESETS.find((preset) => preset.name === 'Ocean')!.style,
      },
      { username: 'alice' },
    )
    second.unmount()
  })

  it('surfaces auth, local save, and unexpected errors and clears them on edit', async () => {
    const view = renderSidebar({ profile: accountProfile })
    mocks.updateUser.mockResolvedValueOnce({ error: { message: 'Username taken' } })
    fireEvent.change(screen.getByPlaceholderText('yourhandle'), {
      target: { value: 'taken' },
    })
    await act(async () => {
      submitForm()
      await Promise.resolve()
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(screen.getByText('Username taken')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save profile' })).toBeEnabled()

    fireEvent.change(screen.getByPlaceholderText('yourhandle'), {
      target: { value: 'taken2' },
    })
    expect(screen.queryByText('Username taken')).not.toBeInTheDocument()

    mocks.updateUser.mockResolvedValueOnce({ error: { message: '' } })
    await act(async () => {
      submitForm()
      await Promise.resolve()
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(screen.getByText('Could not update your profile')).toBeInTheDocument()

    mocks.updateUser.mockRejectedValueOnce(new Error('network down'))
    await act(async () => {
      submitForm()
      await Promise.resolve()
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(screen.getByText('network down')).toBeInTheDocument()

    mocks.updateUser.mockResolvedValue({ error: null })
    mocks.saveProfilePatchLocally.mockRejectedValueOnce('bad cache')
    fireEvent.change(
      screen.getByPlaceholderText('A short line about you, shown on your public profile'),
      { target: { value: 'Bio changed' } },
    )
    await act(async () => {
      submitForm()
      await Promise.resolve()
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(screen.getByText('Could not update your profile')).toBeInTheDocument()
    view.unmount()
  })

  it('handles optional callbacks, cleanup timers, and profile updates', async () => {
    const first = renderSidebar({
      onBannerPreview: undefined,
      onProfileUpdated: undefined,
    })
    mocks.flushPendingProfilePatch.mockClear()
    fireEvent.click(screen.getByRole('button', { name: 'Forest banner' }))
    const nextPanel = first.rerender({
      user: { ...baseUser, id: 'user-2' },
    })
    expect(nextPanel).toBeTruthy()
    expect(mocks.flushPendingProfilePatch).toHaveBeenCalledWith('user-2')

    fireEvent.change(
      screen.getByPlaceholderText('A short line about you, shown on your public profile'),
      { target: { value: 'Unsaved' } },
    )
    await act(async () => {
      submitForm()
      await Promise.resolve()
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(mocks.onProfileUpdated).not.toHaveBeenCalled()
    expect(mocks.onBannerPreview).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Saved' })).toBeEnabled()
    first.unmount()

    mocks.api.close.mockClear()
    mocks.onBannerPreview.mockClear()
    const second = renderSidebar()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(mocks.onBannerPreview).toHaveBeenCalledWith(null)
    expect(mocks.api.close).toHaveBeenCalledTimes(1)
    second.unmount()
  })
})
