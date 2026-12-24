// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'
import type { TelegramStatus } from '../../server/telegram'
import type { TelegramNotificationPreferences } from '../../lib/telegram-preferences'

const mocks = vi.hoisted(() => ({
  panelConfig: null as null | {
    key: string
    width: number
    presentation: string
    mobileHeight: number
    onClose: () => void
    render: (api: { close: (result?: unknown) => void }) => ReactNode
  },
  api: { close: vi.fn() },
  onClose: vi.fn(),
  disconnectTelegram: vi.fn(),
  getTelegramNotificationPreferences: vi.fn(),
  getTelegramStatus: vi.fn(),
  initializeTelegramConnection: vi.fn(),
  syncTelegramBotCommands: vi.fn(),
  updateTelegramNotificationPreferences: vi.fn(),
  statusKey: vi.fn(() => 'telegram-status'),
  prefsKey: vi.fn(() => 'telegram-preferences'),
  readCacheSync: vi.fn(),
  writeCache: vi.fn(),
  writeText: vi.fn(),
}))

vi.mock('../sidebar/NativeSidebar', () => ({
  useSidebarPanel: (_open: boolean, config: NonNullable<typeof mocks.panelConfig>) => {
    mocks.panelConfig = config
  },
}))

vi.mock('../../server/telegram', () => ({
  disconnectTelegram: mocks.disconnectTelegram,
  getTelegramNotificationPreferences: mocks.getTelegramNotificationPreferences,
  getTelegramStatus: mocks.getTelegramStatus,
  initializeTelegramConnection: mocks.initializeTelegramConnection,
  syncTelegramBotCommands: mocks.syncTelegramBotCommands,
  updateTelegramNotificationPreferences: mocks.updateTelegramNotificationPreferences,
}))

vi.mock('../../lib/local-first/connection-cache', () => ({
  telegramStatusCacheKey: mocks.statusKey,
  telegramPreferencesCacheKey: mocks.prefsKey,
}))

vi.mock('../../lib/offline/store', () => ({
  readCacheSync: mocks.readCacheSync,
  writeCache: mocks.writeCache,
}))

import { defaultTelegramNotificationPreferences } from '../../lib/telegram-preferences'
import { TelegramManageSidebar } from './TelegramManageSidebar'

type Deferred<T> = {
  promise: Promise<T>
  resolve: (value: T) => void
  reject: (error: unknown) => void
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void
  let reject!: (error: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

async function flush(ticks = 10) {
  await act(async () => {
    for (let i = 0; i < ticks; i += 1) await Promise.resolve()
  })
}

const makeStatus = (overrides: Partial<TelegramStatus> = {}): TelegramStatus => ({
  signedIn: true,
  configured: true,
  isVerified: false,
  tgUsername: null,
  pairCode: null,
  deepLink: null,
  createdAt: null,
  ...overrides,
})

const verifiedStatus = (overrides: Partial<TelegramStatus> = {}) =>
  makeStatus({ isVerified: true, tgUsername: 'kylrix_user', ...overrides })

const makePrefs = (overrides: Partial<TelegramNotificationPreferences> = {}) => ({
  ...defaultTelegramNotificationPreferences(),
  ...overrides,
})

const renderPanel = (onStatusChange?: (status: TelegramStatus) => void) => {
  const outer = render(
    <TelegramManageSidebar open onClose={mocks.onClose} onStatusChange={onStatusChange} />,
  )
  const panel = mocks.panelConfig!
  const content = render(<>{panel.render(mocks.api)}</>)
  return {
    panel,
    outer,
    content,
    unmount() {
      content.unmount()
      outer.unmount()
    },
  }
}

const originalClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard')

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-01-01T12:00:00.000Z'))
  mocks.panelConfig = null
  mocks.readCacheSync.mockReset()
  mocks.readCacheSync.mockReturnValue(null)
  mocks.writeCache.mockReset()
  mocks.writeCache.mockResolvedValue(undefined)
  mocks.getTelegramStatus.mockReset()
  mocks.getTelegramStatus.mockResolvedValue(verifiedStatus())
  mocks.initializeTelegramConnection.mockReset()
  mocks.initializeTelegramConnection.mockResolvedValue({
    ok: true,
    pairCode: '123456',
    deepLink: 'https://t.me/kylrix_bot?start=1_123456',
    isVerified: false,
    tgUsername: null,
    createdAt: '2026-01-01T12:00:00.000Z',
  })
  mocks.disconnectTelegram.mockReset()
  mocks.disconnectTelegram.mockResolvedValue({ ok: true })
  mocks.syncTelegramBotCommands.mockReset()
  mocks.syncTelegramBotCommands.mockResolvedValue({ ok: true })
  mocks.getTelegramNotificationPreferences.mockReset()
  mocks.getTelegramNotificationPreferences.mockResolvedValue({
    ok: true,
    preferences: makePrefs(),
  })
  mocks.updateTelegramNotificationPreferences.mockReset()
  mocks.updateTelegramNotificationPreferences.mockImplementation(async ({ data }) => ({
    ok: true,
    preferences: data.preferences,
  }))
  mocks.writeText.mockReset()
  mocks.writeText.mockResolvedValue(undefined)
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: mocks.writeText },
  })
})

afterEach(() => {
  vi.useRealTimers()
  if (originalClipboard) {
    Object.defineProperty(navigator, 'clipboard', originalClipboard)
  } else {
    delete (navigator as unknown as Record<string, unknown>).clipboard
  }
})

describe('TelegramManageSidebar', () => {
  it('registers panel, loads initial status and states, and closes', async () => {
    const boot = deferred<TelegramStatus>()
    mocks.getTelegramStatus.mockReturnValueOnce(boot.promise)
    const onStatusChange = vi.fn()
    const view = renderPanel(onStatusChange)
    expect(mocks.panelConfig).toMatchObject({
      key: 'telegram-manage',
      width: 460,
      presentation: 'bottom',
      mobileHeight: 60,
      onClose: mocks.onClose,
    })
    expect(screen.getByText('Telegram')).toBeInTheDocument()
    expect(screen.getByText('Loading…')).toBeInTheDocument()
    expect(screen.getByText('Loading Telegram…')).toBeInTheDocument()

    const signedOut = makeStatus({ signedIn: false, configured: false })
    await act(async () => {
      boot.resolve(signedOut)
    })
    await flush()
    expect(screen.getByText('Sign in to connect and manage Telegram.')).toBeInTheDocument()
    expect(screen.getByText('Manage connection & alerts')).toBeInTheDocument()
    expect(onStatusChange).toHaveBeenCalledWith(signedOut)
    expect(mocks.writeCache).toHaveBeenCalledWith('telegram-status', [signedOut])
    expect(mocks.getTelegramNotificationPreferences).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(mocks.api.close).toHaveBeenCalledTimes(1)
    view.unmount()

    mocks.getTelegramStatus.mockResolvedValueOnce(makeStatus({ configured: false }))
    mocks.readCacheSync.mockReturnValueOnce({ items: [makeStatus({ configured: false })] })
    const notConfigured = renderPanel()
    expect(screen.getByText('Telegram is not enabled here')).toBeInTheDocument()
    await flush()
    notConfigured.unmount()

    mocks.getTelegramStatus.mockRejectedValueOnce(new Error('status down'))
    const failed = renderPanel()
    await flush()
    expect(screen.getByText('Could not load Telegram status. Try again.')).toBeInTheDocument()
    expect(screen.queryByText('Loading Telegram…')).not.toBeInTheDocument()
    failed.unmount()

    const late = deferred<TelegramStatus>()
    mocks.getTelegramStatus.mockReturnValueOnce(late.promise)
    const unmounted = renderPanel()
    unmounted.unmount()
    await act(async () => {
      late.resolve(makeStatus({ signedIn: false }))
    })
    await flush()

    const lateError = deferred<TelegramStatus>()
    mocks.getTelegramStatus.mockReturnValueOnce(lateError.promise)
    const unmountedError = renderPanel()
    unmountedError.unmount()
    await act(async () => {
      lateError.reject(new Error('late'))
    })
    await flush()
  })

  it('boots verified and unverified accounts, loads preferences, and handles cache/write errors', async () => {
    const onStatusChange = vi.fn()
    mocks.getTelegramStatus.mockResolvedValueOnce(
      verifiedStatus({ tgUsername: null, isVerified: true }),
    )
    mocks.syncTelegramBotCommands.mockRejectedValueOnce(new Error('sync'))
    mocks.writeCache.mockRejectedValueOnce(new Error('cache'))
    const verified = renderPanel(onStatusChange)
    await flush()
    expect(screen.getAllByText('Connected').length).toBeGreaterThanOrEqual(1)
    expect(screen.getByText('Connected', { selector: 'p' })).toBeInTheDocument()
    expect(screen.getByText(/Linked to Telegram\./)).toBeInTheDocument()
    expect(screen.getByText('Telegram alerts enabled')).toBeInTheDocument()
    expect(mocks.syncTelegramBotCommands).toHaveBeenCalled()
    expect(mocks.getTelegramNotificationPreferences).toHaveBeenCalled()
    verified.unmount()

    mocks.getTelegramStatus.mockResolvedValueOnce(
      verifiedStatus({ tgUsername: 'alice' }),
    )
    mocks.syncTelegramBotCommands.mockResolvedValueOnce({ ok: true })
    const named = renderPanel()
    await flush()
    expect(screen.getByText('Connected as @alice')).toBeInTheDocument()
    expect(screen.getByText(/Linked to Telegram/)).toBeInTheDocument()
    expect(screen.getByText('@alice')).toBeInTheDocument()
    expect(new Date().toISOString()).toBe('2026-01-01T12:00:00.000Z')
    named.unmount()

    mocks.getTelegramStatus.mockResolvedValueOnce(makeStatus({ configured: false }))
    mocks.getTelegramNotificationPreferences.mockResolvedValueOnce({
      ok: false,
      error: 'nope',
    })
    const disabled = renderPanel()
    await flush()
    expect(screen.getByText('Telegram is not enabled here')).toBeInTheDocument()
    disabled.unmount()

    mocks.getTelegramStatus.mockResolvedValueOnce(makeStatus({ configured: false }))
    mocks.getTelegramNotificationPreferences.mockRejectedValueOnce(new Error('prefs fail'))
    const prefsError = renderPanel()
    await flush()
    prefsError.unmount()

    const cachedPrefs = makePrefs({
      enabled: false,
      watchedResourceIds: ['idea-1'],
      actions: { ...defaultTelegramNotificationPreferences().actions, invites: false },
      objects: { ...defaultTelegramNotificationPreferences().objects, note: false },
    })
    mocks.readCacheSync.mockImplementation((key: string) =>
      key === 'telegram-status'
        ? { items: [verifiedStatus({ tgUsername: 'cached' })] }
        : { items: [cachedPrefs] },
    )
    mocks.getTelegramStatus.mockResolvedValueOnce(verifiedStatus({ tgUsername: 'cached' }))
    const cached = renderPanel()
    expect(screen.getByText('Connected as @cached')).toBeInTheDocument()
    expect(screen.getByText('idea-1')).toBeInTheDocument()
    const enabledCheckbox = screen.getByLabelText('Telegram alerts enabled') as HTMLInputElement
    expect(enabledCheckbox.checked).toBe(false)
    expect(
      (screen.getByLabelText('Invites & sharing') as HTMLInputElement).disabled,
    ).toBe(true)
    await flush()
    cached.unmount()

    mocks.readCacheSync.mockReset()
    mocks.readCacheSync.mockReturnValue(null)
    mocks.getTelegramStatus.mockResolvedValueOnce(verifiedStatus())
    mocks.writeCache.mockRejectedValueOnce(new Error('boot cache'))
    const bootCacheError = renderPanel()
    await flush()
    bootCacheError.unmount()
  })

  it('initializes pairing with fallback timestamps, verified result, errors, and copy/expiry countdown', async () => {
    mocks.getTelegramStatus.mockResolvedValue(makeStatus({ isVerified: false }))
    mocks.getTelegramStatus.mockResolvedValueOnce(makeStatus())
    mocks.getTelegramNotificationPreferences.mockReturnValue(new Promise(() => {}))
    mocks.initializeTelegramConnection.mockResolvedValueOnce({
      ok: true,
      pairCode: '654321',
      deepLink: 'https://t.me/kylrix_bot?start=1_654321',
      isVerified: false,
      tgUsername: null,
      createdAt: null,
    })
    const view = renderPanel()
    await flush()
    expect(mocks.initializeTelegramConnection).toHaveBeenCalledWith({ data: { force: false } })
    expect(screen.getByText('654321')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Start bot/ })).toHaveAttribute(
      'href',
      'https://t.me/kylrix_bot?start=1_654321',
    )
    expect(screen.getByText('03:00')).toBeInTheDocument()
    expect(mocks.getTelegramNotificationPreferences).toHaveBeenCalled()
    expect(
      (screen.getByLabelText('Mentions') as HTMLInputElement).disabled,
    ).toBe(true)

    await act(async () => {
      vi.advanceTimersByTime(1000)
    })
    expect(screen.getByText('02:59')).toBeInTheDocument()
    await act(async () => {
      vi.advanceTimersByTime(120000)
    })
    expect(screen.getByText('00:59')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Copy pairing code' }))
    await flush()
    expect(mocks.writeText).toHaveBeenCalledWith('654321')
    expect(screen.getByText('Copied')).toBeInTheDocument()
    await act(async () => {
      vi.advanceTimersByTime(1800)
    })
    expect(screen.queryByText('Copied')).not.toBeInTheDocument()

    mocks.writeText.mockRejectedValueOnce(new Error('denied'))
    fireEvent.click(screen.getByRole('button', { name: 'Copy pairing code' }))
    await flush()
    expect(screen.queryByText('Copied')).not.toBeInTheDocument()
    view.unmount()

    mocks.getTelegramStatus.mockResolvedValueOnce(makeStatus())
    mocks.initializeTelegramConnection.mockResolvedValueOnce({
      ok: true,
      pairCode: '999999',
      deepLink: 'https://t.me/x?start=9',
      isVerified: false,
      tgUsername: null,
      createdAt: '2026-01-01T11:50:00.000Z',
    })
    const expired = renderPanel()
    await flush()
    expect(screen.getByText('Expired')).toBeInTheDocument()
    expired.unmount()

    mocks.getTelegramStatus.mockResolvedValueOnce(makeStatus())
    mocks.initializeTelegramConnection.mockResolvedValueOnce({
      ok: true,
      pairCode: '111111',
      deepLink: 'https://t.me/x',
      isVerified: false,
      tgUsername: null,
      createdAt: 'not-a-date',
    })
    const invalidDate = renderPanel()
    await flush()
    expect(screen.getByText('03:00')).toBeInTheDocument()
    invalidDate.unmount()

    mocks.getTelegramStatus.mockResolvedValueOnce(makeStatus())
    mocks.initializeTelegramConnection.mockResolvedValueOnce({ ok: false, error: 'Init failed' })
    const initError = renderPanel()
    await flush()
    expect(screen.getByText('Init failed')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Generate pairing link/ })).toBeInTheDocument()
    initError.unmount()

    mocks.getTelegramStatus.mockResolvedValueOnce(makeStatus())
    mocks.initializeTelegramConnection.mockRejectedValueOnce(new Error('boom'))
    const initThrow = renderPanel()
    await flush()
    expect(screen.getByText('Could not start Telegram pairing. Try again.')).toBeInTheDocument()
    initThrow.unmount()

    mocks.getTelegramStatus.mockResolvedValueOnce(makeStatus())
    const pendingInit = deferred<Record<string, unknown>>()
    mocks.initializeTelegramConnection.mockReturnValueOnce(pendingInit.promise)
    const initializing = renderPanel()
    await flush(2)
    expect(screen.getByText('Preparing your pairing link…')).toBeInTheDocument()
    mocks.syncTelegramBotCommands.mockRejectedValueOnce(new Error('init sync'))
    await act(async () => {
      pendingInit.resolve({
        ok: true,
        isVerified: true,
        tgUsername: 'verified_now',
        pairCode: '',
        deepLink: 'https://t.me/kylrix_bot',
        createdAt: '2026-01-01T12:00:00.000Z',
      })
    })
    await flush()
    expect(screen.getByText('Connected as @verified_now')).toBeInTheDocument()
    initializing.unmount()

    mocks.getTelegramStatus.mockResolvedValueOnce(makeStatus())
    mocks.initializeTelegramConnection.mockResolvedValueOnce({ ok: false, error: 'boot fail' })
    const pendingManual = deferred<Record<string, unknown>>()
    const manual = renderPanel()
    await flush()
    expect(screen.getByText('Generate pairing link')).toBeInTheDocument()
    mocks.initializeTelegramConnection.mockReturnValueOnce(pendingManual.promise)
    fireEvent.click(screen.getByRole('button', { name: 'Generate pairing link' }))
    await flush(2)
    expect(screen.getByText('Preparing your pairing link…')).toBeInTheDocument()
    await act(async () => {
      pendingManual.resolve({
        ok: false,
        error: 'nope',
      })
    })
    await flush()
    expect(screen.getByText('nope')).toBeInTheDocument()
    manual.unmount()
  })

  it('polls pairing status, supports manual check/new code, and handles polling branches', async () => {
    const pairStatus = makeStatus({
      pairCode: '222222',
      deepLink: 'https://t.me/x?start=code',
      createdAt: '2026-01-01T11:59:00.000Z',
    })
    const pairInit = {
      ok: true,
      pairCode: '222222',
      deepLink: 'https://t.me/x?start=code',
      isVerified: false,
      tgUsername: null,
      createdAt: '2026-01-01T11:59:00.000Z',
    }
    mocks.initializeTelegramConnection.mockResolvedValue(pairInit)
    mocks.getTelegramStatus
      .mockResolvedValueOnce(pairStatus)
      .mockResolvedValueOnce(makeStatus({ isVerified: false, pairCode: '222222', deepLink: 'https://t.me/x' }))
      .mockResolvedValueOnce(verifiedStatus({ tgUsername: 'polled' }))
    mocks.syncTelegramBotCommands.mockRejectedValueOnce(new Error('poll sync'))
    const polled = renderPanel()
    await flush()
    expect(screen.getByText('02:00')).toBeInTheDocument()
    await act(async () => {
      vi.advanceTimersByTime(6000)
    })
    await flush()
    expect(screen.getByText('222222')).toBeInTheDocument()
    await act(async () => {
      vi.advanceTimersByTime(6000)
    })
    await flush()
    expect(screen.getByText('Connected as @polled')).toBeInTheDocument()
    expect(mocks.syncTelegramBotCommands).toHaveBeenCalled()
    polled.unmount()

    mocks.getTelegramStatus.mockResolvedValueOnce(pairStatus)
    const notReady = renderPanel()
    await flush()
    mocks.getTelegramStatus
      .mockResolvedValueOnce(makeStatus({ isVerified: false }))
      .mockResolvedValueOnce(verifiedStatus({ tgUsername: 'manual' }))
    fireEvent.click(screen.getByRole('button', { name: /Check status/ }))
    await flush()
    expect(
      screen.getByText('Not connected yet. Open the bot and press Start with the code above.'),
    ).toBeInTheDocument()
    mocks.syncTelegramBotCommands.mockRejectedValueOnce(new Error('check sync'))
    fireEvent.click(screen.getByRole('button', { name: /Check status/ }))
    await flush()
    expect(screen.getByText('Connected as @manual')).toBeInTheDocument()
    notReady.unmount()

    mocks.getTelegramStatus.mockResolvedValueOnce(pairStatus)
    const checkError = renderPanel()
    await flush()
    mocks.getTelegramStatus.mockRejectedValueOnce(new Error('check down'))
    fireEvent.click(screen.getByRole('button', { name: /Check status/ }))
    await flush()
    expect(screen.getByText('Could not check Telegram status. Try again.')).toBeInTheDocument()
    checkError.unmount()

    const pendingCheck = deferred<TelegramStatus>()
    mocks.getTelegramStatus.mockResolvedValueOnce(pairStatus)
    const checking = renderPanel()
    await flush()
    mocks.getTelegramStatus.mockReturnValueOnce(pendingCheck.promise)
    fireEvent.click(screen.getByRole('button', { name: /Check status/ }))
    await flush(2)
    expect(screen.getByText('Checking…')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Checking/ })).toBeDisabled()
    await act(async () => {
      pendingCheck.resolve(makeStatus({ isVerified: false }))
    })
    await flush()
    checking.unmount()

    const pollPending = deferred<TelegramStatus>()
    mocks.getTelegramStatus.mockClear()
    mocks.getTelegramStatus.mockResolvedValueOnce(pairStatus).mockReturnValueOnce(pollPending.promise)
    const inFlight = renderPanel()
    await flush()
    await act(async () => {
      vi.advanceTimersByTime(6000)
    })
    expect(mocks.getTelegramStatus).toHaveBeenCalledTimes(2)
    await act(async () => {
      vi.advanceTimersByTime(6000)
    })
    expect(mocks.getTelegramStatus).toHaveBeenCalledTimes(2)
    await act(async () => {
      pollPending.resolve(makeStatus({ isVerified: false }))
    })
    await flush()
    inFlight.unmount()

    const aborted = deferred<TelegramStatus>()
    mocks.getTelegramStatus.mockResolvedValueOnce(pairStatus).mockReturnValueOnce(aborted.promise)
    const abortedView = renderPanel()
    await flush()
    await act(async () => {
      vi.advanceTimersByTime(6000)
    })
    abortedView.unmount()
    await act(async () => {
      aborted.resolve(verifiedStatus())
    })
    await flush()

    mocks.getTelegramStatus.mockResolvedValueOnce(pairStatus).mockRejectedValueOnce(new Error('poll'))
    const pollError = renderPanel()
    await flush()
    await act(async () => {
      vi.advanceTimersByTime(6000)
    })
    await flush()
    expect(screen.getByText('222222')).toBeInTheDocument()
    pollError.unmount()

    mocks.getTelegramStatus.mockResolvedValueOnce(pairStatus)
    const newCodePending = deferred<Record<string, unknown>>()
    const newCode = renderPanel()
    await flush()
    mocks.initializeTelegramConnection.mockReturnValueOnce(newCodePending.promise)
    fireEvent.click(screen.getByRole('button', { name: /New code/ }))
    await flush(2)
    expect(mocks.initializeTelegramConnection).toHaveBeenLastCalledWith({ data: { force: true } })
    await act(async () => {
      newCodePending.resolve({
        ok: true,
        pairCode: '333333',
        deepLink: 'https://t.me/x?start=3',
        isVerified: false,
        createdAt: '2026-01-01T12:00:00.000Z',
      })
    })
    await flush()
    expect(screen.getByText('333333')).toBeInTheDocument()
    newCode.unmount()
  })

  it('updates notification rules with all toggles, watched ids, saving states, and errors', async () => {
    mocks.getTelegramStatus.mockResolvedValueOnce(verifiedStatus())
    mocks.writeCache.mockRejectedValue(new Error('prefs cache'))
    mocks.getTelegramNotificationPreferences.mockResolvedValueOnce({
      ok: true,
      preferences: makePrefs({ watchedResourceIds: ['old-1'] }),
    })
    const view = renderPanel()
    await flush()
    expect(screen.getByText('old-1')).toBeInTheDocument()

    const pendingSave = deferred<Record<string, unknown>>()
    mocks.updateTelegramNotificationPreferences.mockReturnValueOnce(pendingSave.promise)
    fireEvent.click(screen.getByLabelText('Telegram alerts enabled'))
    await flush(2)
    expect(screen.getByText('Saving…')).toBeInTheDocument()
    await act(async () => {
      pendingSave.resolve({ ok: true, preferences: makePrefs({ enabled: false }) })
    })
    await flush()
    expect(screen.getByText('Saved')).toBeInTheDocument()
    await act(async () => {
      vi.advanceTimersByTime(1800)
    })
    expect(screen.queryByText('Saved')).not.toBeInTheDocument()

    mocks.updateTelegramNotificationPreferences.mockResolvedValueOnce({
      ok: false,
      error: 'Save rejected',
    })
    fireEvent.click(screen.getByLabelText('Invites & sharing'))
    await flush()
    expect(screen.getByText('Save rejected')).toBeInTheDocument()

    mocks.updateTelegramNotificationPreferences.mockRejectedValueOnce(new Error('save boom'))
    fireEvent.click(screen.getByLabelText('Ideas'))
    await flush()
    expect(screen.getByText('Could not save notification rules. Try again.')).toBeInTheDocument()

    mocks.updateTelegramNotificationPreferences.mockResolvedValueOnce({
      ok: true,
      preferences: makePrefs({ enabled: true }),
    })
    const textarea = screen.getByPlaceholderText(/Paste item IDs/)
    fireEvent.change(textarea, { target: { value: ' a , b\n c , , ' } })
    fireEvent.blur(textarea)
    await flush()
    expect(mocks.updateTelegramNotificationPreferences).toHaveBeenLastCalledWith({
      data: {
        preferences: expect.objectContaining({
          watchedResourceIds: ['a', 'b', 'c'],
        }),
      },
    })
    view.unmount()
  })

  it('disconnects verified accounts with success, error, and fallback states', async () => {
    mocks.getTelegramStatus
      .mockResolvedValueOnce(verifiedStatus({ tgUsername: 'alice' }))
      .mockResolvedValueOnce(makeStatus({ isVerified: false }))
    const onStatusChange = vi.fn()
    const view = renderPanel(onStatusChange)
    await flush()
    const pending = deferred<{ ok: boolean }>()
    mocks.disconnectTelegram.mockReturnValueOnce(pending.promise)
    fireEvent.click(screen.getByRole('button', { name: 'Disconnect Telegram' }))
    await flush(2)
    expect(screen.getByText('Disconnecting…')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Disconnecting/ })).toBeDisabled()
    await act(async () => {
      pending.resolve({ ok: true })
    })
    await flush()
    expect(mocks.disconnectTelegram).toHaveBeenCalled()
    expect(mocks.getTelegramStatus).toHaveBeenCalledTimes(2)
    expect(screen.getByText('Generate pairing link')).toBeInTheDocument()
    view.unmount()

    mocks.getTelegramStatus.mockResolvedValueOnce(verifiedStatus())
    mocks.disconnectTelegram.mockResolvedValueOnce({ ok: false, error: 'Cannot disconnect' })
    const rejected = renderPanel()
    await flush()
    fireEvent.click(screen.getByRole('button', { name: 'Disconnect Telegram' }))
    await flush()
    expect(screen.getByText('Cannot disconnect')).toBeInTheDocument()
    rejected.unmount()

    mocks.getTelegramStatus.mockResolvedValueOnce(verifiedStatus())
    mocks.disconnectTelegram.mockRejectedValueOnce(new Error('disconnect boom'))
    const thrown = renderPanel()
    await flush()
    fireEvent.click(screen.getByRole('button', { name: 'Disconnect Telegram' }))
    await flush()
    expect(screen.getByText('Could not disconnect Telegram. Try again.')).toBeInTheDocument()
    thrown.unmount()
  })
})
