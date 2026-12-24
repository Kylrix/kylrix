// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => {
  const vault = {
    mek: null as Uint8Array<ArrayBuffer> | null,
    isUnlocked: false,
    status: null as Record<string, unknown> | null,
    keychain: [] as Array<Record<string, unknown>>,
    usePasskeysByDefault: false,
    lock: vi.fn(),
    refreshStatus: vi.fn(),
    refreshKeychain: vi.fn(),
    ensureVaultReadyForUse: vi.fn(),
    requestSudo: vi.fn(),
    setUsePasskeysByDefault: vi.fn(),
  }
  return {
    vault,
    panelConfig: null as null | { open: boolean; config: Record<string, any> },
    api: { close: vi.fn() },
    switches: [] as Array<Record<string, any>>,
    passkeySidebarProps: null as Record<string, any> | null,
    twoFactorSidebarProps: null as Record<string, any> | null,
    assign: vi.fn(),
    readCacheSync: vi.fn(),
    writeCache: vi.fn(),
    listActiveSessions: vi.fn(),
    revokeActiveSession: vi.fn(),
    revokeOtherSessions: vi.fn(),
    bytesToBase64: vi.fn(),
    enableManagedConvenience: vi.fn(),
    disableManagedConvenience: vi.fn(),
    isWebAuthnSupported: vi.fn(),
    listPasskeys: vi.fn(),
    updatePasskey: vi.fn(),
    deletePasskey: vi.fn(),
    listCurrentMfaFactors: vi.fn(),
    refreshAuthSession: vi.fn(),
    activateAccountLockdown: vi.fn(),
    refreshShell: vi.fn(),
    onOpenSecurityManager: vi.fn(),
  }
})

vi.mock('@tanstack/react-router', () => ({
  Link: ({ to, children, ...rest }: { to: string; children: React.ReactNode }) => (
    <a href={to} {...rest}>
      {children}
    </a>
  ),
}))

vi.mock('../sidebar/NativeSidebar', () => ({
  useSidebarPanel: (open: boolean, config: Record<string, any>) => {
    mocks.panelConfig = { open, config }
  },
}))

vi.mock('./SidebarChoiceField', () => ({
  SettingsSwitch: (props: Record<string, any>) => {
    const index = mocks.switches.length
    mocks.switches.push(props)
    return (
      <button
        type="button"
        role="switch"
        data-switch-index={index}
        aria-label={props.label}
        aria-checked={props.checked}
        disabled={props.disabled}
        onClick={() => props.onChange(!props.checked)}
      />
    )
  },
}))

vi.mock('../vault/VaultSession', () => ({
  useVaultSession: () => mocks.vault,
}))

vi.mock('../../lib/offline/store', () => ({
  readCacheSync: mocks.readCacheSync,
  writeCache: mocks.writeCache,
}))

vi.mock('../../server/security', () => ({
  listActiveSessions: mocks.listActiveSessions,
  revokeActiveSession: mocks.revokeActiveSession,
  revokeOtherSessions: mocks.revokeOtherSessions,
}))

vi.mock('../../lib/vault-crypto', () => ({
  bytesToBase64: mocks.bytesToBase64,
}))

vi.mock('../../server/vault-security', () => ({
  enableManagedConvenience: mocks.enableManagedConvenience,
  disableManagedConvenience: mocks.disableManagedConvenience,
}))

vi.mock('../../lib/webauthn-utils', () => ({
  isWebAuthnSupported: mocks.isWebAuthnSupported,
}))

vi.mock('../../server/passkeys', () => ({
  listPasskeys: mocks.listPasskeys,
  updatePasskey: mocks.updatePasskey,
  deletePasskey: mocks.deletePasskey,
}))

vi.mock('../../lib/mfa', () => ({
  listCurrentMfaFactors: mocks.listCurrentMfaFactors,
  refreshAuthSession: mocks.refreshAuthSession,
}))

vi.mock('./TwoFactorSidebar', () => ({
  TwoFactorSidebar: (props: Record<string, any>) => {
    mocks.twoFactorSidebarProps = props
    if (!props.open) return null
    return (
      <div>
        <button type="button" onClick={props.onClose}>
          mock-two-factor-close
        </button>
        <button type="button" onClick={props.onChanged}>
          mock-two-factor-changed
        </button>
      </div>
    )
  },
}))

vi.mock('./PasskeySidebar', () => ({
  PasskeySidebar: (props: Record<string, any>) => {
    mocks.passkeySidebarProps = props
    if (!props.open) return null
    return (
      <div>
        <button type="button" onClick={props.onClose}>
          mock-passkey-close
        </button>
        <button type="button" onClick={() => props.onSaved('Passkey saved.')}>
          mock-passkey-saved
        </button>
      </div>
    )
  },
}))

vi.mock('../../server/account-lockdown', () => ({
  activateAccountLockdown: mocks.activateAccountLockdown,
}))

vi.mock('../../lib/local-first/shell-store', () => ({
  refreshShell: mocks.refreshShell,
}))

import { SecuritySettings } from './SecuritySettings'

const BASE_STATUS = {
  enabled: false,
  managed: false,
  legacy: false,
  needsMint: false,
  personalKeychain: false,
  managedAvailable: false,
  mode: 'none',
}

const EMPTY_FACTORS = { email: false, totp: false, passkey: false, mfaEnabled: false }

const deferred = <T,>() => {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

const flush = async () => {
  for (let index = 0; index < 5; index += 1) {
    await act(async () => {
      await Promise.resolve()
    })
  }
}

const card = (title: string) => {
  const heading = screen.getByRole('heading', { name: title })
  const section = heading.closest('section')
  if (!section) throw new Error(`No section for ${title}`)
  return within(section)
}

const switchOn = (button: HTMLElement) => {
  const index = Number(button.getAttribute('data-switch-index'))
  return mocks.switches[index]
}

const triggerSwitch = (button: HTMLElement, next: boolean) => {
  act(() => {
    switchOn(button).onChange(next)
  })
}

let originalLocation: PropertyDescriptor | undefined

const renderSettings = (props?: {
  userId?: string
  hasTeamsAccess?: boolean
}) =>
  render(
    <SecuritySettings
      userId={props?.userId ?? 'user-1'}
      hasTeamsAccess={props?.hasTeamsAccess ?? false}
      onOpenSecurityManager={mocks.onOpenSecurityManager}
    />,
  )

beforeEach(() => {
  vi.resetAllMocks()
  mocks.panelConfig = null
  mocks.switches = []
  mocks.passkeySidebarProps = null
  mocks.twoFactorSidebarProps = null

  mocks.vault.mek = null
  mocks.vault.isUnlocked = false
  mocks.vault.status = null
  mocks.vault.keychain = []
  mocks.vault.usePasskeysByDefault = false
  mocks.vault.refreshStatus.mockResolvedValue(BASE_STATUS)
  mocks.vault.refreshKeychain.mockResolvedValue([])
  mocks.vault.ensureVaultReadyForUse.mockResolvedValue(null)
  mocks.vault.requestSudo.mockImplementation(() => undefined)
  mocks.vault.setUsePasskeysByDefault.mockImplementation(() => undefined)

  mocks.readCacheSync.mockReturnValue(null)
  mocks.writeCache.mockResolvedValue(undefined)
  mocks.listActiveSessions.mockResolvedValue([])
  mocks.revokeActiveSession.mockResolvedValue({ ok: true })
  mocks.revokeOtherSessions.mockResolvedValue({ ok: true })
  mocks.bytesToBase64.mockReturnValue('b64-mek')
  mocks.enableManagedConvenience.mockResolvedValue(undefined)
  mocks.disableManagedConvenience.mockResolvedValue(undefined)
  mocks.isWebAuthnSupported.mockReturnValue(true)
  mocks.listPasskeys.mockResolvedValue([])
  mocks.updatePasskey.mockResolvedValue(undefined)
  mocks.deletePasskey.mockResolvedValue(undefined)
  mocks.listCurrentMfaFactors.mockResolvedValue(EMPTY_FACTORS)
  mocks.refreshAuthSession.mockResolvedValue(undefined)
  mocks.activateAccountLockdown.mockResolvedValue(undefined)
  mocks.refreshShell.mockResolvedValue(undefined)

  originalLocation = Object.getOwnPropertyDescriptor(window, 'location')
  Object.defineProperty(window, 'location', {
    configurable: true,
    value: { href: 'http://localhost/', assign: mocks.assign },
  })
})

afterEach(() => {
  if (originalLocation) Object.defineProperty(window, 'location', originalLocation)
})

describe('SecuritySettings', () => {
  it('renders vault and managed unlock states across status combinations', async () => {
    const view = renderSettings()
    await flush()

    expect(card('Vault & master password').getByText('Checking status…')).toBeInTheDocument()
    expect(card('Vault & master password').getByText('Checking how your vault is protected…')).toBeInTheDocument()
    expect(card('Vault & master password').getByRole('button', { name: 'Unlock vault' })).toBeDisabled()
    expect(card('Managed unlock').getByText('Checking…')).toBeInTheDocument()
    expect(card('Managed unlock').getByText('Checking managed unlock status…')).toBeInTheDocument()

    mocks.vault.status = BASE_STATUS
    view.rerender(
      <SecuritySettings userId="user-1" hasTeamsAccess={false} onOpenSecurityManager={mocks.onOpenSecurityManager} />,
    )
    await flush()

    expect(card('Vault & master password').getByText('Locked')).toBeInTheDocument()
    expect(card('Vault & master password').getByText('No personal keychain')).toBeInTheDocument()
    expect(card('Vault & master password').getByText('Managed unlock off')).toBeInTheDocument()
    expect(card('Vault & master password').getByText(/has not been set up yet/)).toBeInTheDocument()
    expect(card('Vault & master password').queryByText(/Master passwords:/)).not.toBeInTheDocument()
    expect(card('Managed unlock').getByText('Off')).toBeInTheDocument()
    expect(card('Managed unlock').getByText(/There is no managed copy of your key/)).toBeInTheDocument()

    mocks.vault.status = { ...BASE_STATUS, personalKeychain: true, mode: 'personal' }
    mocks.vault.keychain = []
    view.rerender(
      <SecuritySettings userId="user-1" hasTeamsAccess={false} onOpenSecurityManager={mocks.onOpenSecurityManager} />,
    )
    await flush()

    expect(card('Vault & master password').getByText('Personal keychain')).toBeInTheDocument()
    expect(card('Vault & master password').getByText(/locked\. Unlock it with your master password/)).toBeInTheDocument()
    expect(card('Vault & master password').getByText('Master passwords: 0')).toBeInTheDocument()
    expect(card('Vault & master password').getByText('Passkey unlocks: 0')).toBeInTheDocument()
    expect(card('Vault & master password').getByRole('button', { name: 'Change master password' })).toBeInTheDocument()

    mocks.vault.status = { ...BASE_STATUS, legacy: true, mode: 'managed' }
    mocks.vault.keychain = []
    view.rerender(
      <SecuritySettings userId="user-1" hasTeamsAccess={false} onOpenSecurityManager={mocks.onOpenSecurityManager} />,
    )
    await flush()
    expect(card('Vault & master password').getByText(/locked and currently uses managed unlock/)).toBeInTheDocument()

    mocks.vault.status = {
      ...BASE_STATUS,
      enabled: true,
      managed: true,
      personalKeychain: true,
      mode: 'personal',
    }
    mocks.vault.isUnlocked = true
    mocks.vault.keychain = [{ type: 'password' }, { type: 'passkey' }]
    view.rerender(
      <SecuritySettings userId="user-1" hasTeamsAccess={false} onOpenSecurityManager={mocks.onOpenSecurityManager} />,
    )
    await flush()

    expect(card('Vault & master password').getByText('Unlocked here')).toBeInTheDocument()
    expect(card('Vault & master password').getByText('Managed unlock on')).toBeInTheDocument()
    expect(card('Vault & master password').getByText(/open in this browser/)).toBeInTheDocument()
    expect(card('Vault & master password').getByText('Master password: 1')).toBeInTheDocument()
    expect(card('Vault & master password').getByText('Passkey unlock: 1')).toBeInTheDocument()
    expect(card('Managed unlock').getByText('On')).toBeInTheDocument()
    expect(card('Managed unlock').getByText(/Managed unlock is active/)).toBeInTheDocument()
    expect(card('Managed unlock').getByText('A sealed managed copy of your key is available to this account.')).toBeInTheDocument()

    const lockButton = card('Vault & master password').getByRole('button', { name: 'Lock vault' })
    fireEvent.click(lockButton)
    expect(mocks.vault.lock).toHaveBeenCalledTimes(1)
    expect(card('Vault & master password').getByText('Vault locked on this device.')).toBeInTheDocument()

    mocks.vault.status = {
      ...BASE_STATUS,
      enabled: true,
      managed: false,
      legacy: true,
      personalKeychain: false,
      mode: 'managed',
    }
    mocks.vault.isUnlocked = false
    view.rerender(
      <SecuritySettings userId="user-1" hasTeamsAccess={false} onOpenSecurityManager={mocks.onOpenSecurityManager} />,
    )
    await flush()
    expect(card('Managed unlock').getByText(/This is currently your only way to open the vault/)).toBeInTheDocument()
    expect(card('Managed unlock').getByText(/take ownership, then you can turn off/)).toBeInTheDocument()
    expect(card('Managed unlock').getByRole('switch', { name: 'Managed unlock' })).toBeDisabled()
  })

  it('handles vault unlock, sudo fallbacks, master password flows, and refresh errors', async () => {
    mocks.vault.status = BASE_STATUS
    const view = renderSettings()
    await flush()

    mocks.vault.refreshStatus.mockClear()
    mocks.vault.refreshKeychain.mockClear()
    const unlockDeferred = deferred<Uint8Array<ArrayBuffer> | null>()
    mocks.vault.ensureVaultReadyForUse.mockReturnValueOnce(unlockDeferred.promise)
    fireEvent.click(card('Vault & master password').getByRole('button', { name: 'Unlock vault' }))
    expect(card('Vault & master password').getByRole('button', { name: 'Unlocking…' })).toBeDisabled()
    await act(async () => {
      unlockDeferred.resolve(new Uint8Array([1, 2, 3]))
    })
    await flush()
    expect(card('Vault & master password').getByText('Vault unlocked.')).toBeInTheDocument()
    expect(mocks.vault.refreshStatus).toHaveBeenCalled()

    mocks.vault.refreshStatus.mockClear()
    mocks.vault.refreshKeychain.mockClear()
    mocks.vault.ensureVaultReadyForUse.mockResolvedValueOnce(null)
    fireEvent.click(card('Vault & master password').getByRole('button', { name: 'Unlock vault' }))
    await flush()
    expect(mocks.vault.requestSudo).toHaveBeenLastCalledWith(
      expect.objectContaining({ intent: 'unlock', reason: 'Unlock your vault' }),
    )
    const sudoOptions = mocks.vault.requestSudo.mock.calls.at(-1)![0]
    act(() => sudoOptions.onSuccess())
    expect(card('Vault & master password').getByText('Vault unlocked.')).toBeInTheDocument()
    expect(mocks.vault.refreshStatus).toHaveBeenCalled()
    expect(mocks.vault.refreshKeychain).toHaveBeenCalled()

    mocks.vault.ensureVaultReadyForUse.mockRejectedValueOnce(new Error('unlock failed'))
    fireEvent.click(card('Vault & master password').getByRole('button', { name: 'Unlock vault' }))
    await flush()
    expect(card('Vault & master password').getByText('unlock failed')).toBeInTheDocument()

    mocks.vault.ensureVaultReadyForUse.mockRejectedValueOnce('nope')
    fireEvent.click(card('Vault & master password').getByRole('button', { name: 'Unlock vault' }))
    await flush()
    expect(card('Vault & master password').getByText('Could not unlock your vault')).toBeInTheDocument()

    fireEvent.click(card('Vault & master password').getByRole('button', { name: 'Set up master password' }))
    expect(mocks.vault.requestSudo).toHaveBeenLastCalledWith(
      expect.objectContaining({ intent: 'setup', reason: 'Set up your master password' }),
    )
    const setupOptions = mocks.vault.requestSudo.mock.calls.at(-1)![0]
    act(() => setupOptions.onSuccess())
    expect(card('Vault & master password').getByText('Master password set up.')).toBeInTheDocument()

    mocks.vault.refreshStatus.mockRejectedValueOnce(new Error('refresh failed'))
    fireEvent.click(card('Vault & master password').getByRole('button', { name: 'Refresh' }))
    await flush()
    expect(card('Vault & master password').getByText('refresh failed')).toBeInTheDocument()

    mocks.vault.refreshStatus.mockRejectedValueOnce('bad refresh')
    fireEvent.click(card('Vault & master password').getByRole('button', { name: 'Refresh' }))
    await flush()
    expect(card('Vault & master password').getByText('Could not refresh vault status')).toBeInTheDocument()

    mocks.vault.status = { ...BASE_STATUS, personalKeychain: true, mode: 'personal' }
    view.rerender(
      <SecuritySettings userId="user-1" hasTeamsAccess={false} onOpenSecurityManager={mocks.onOpenSecurityManager} />,
    )
    await flush()
    mocks.vault.refreshStatus.mockResolvedValueOnce(BASE_STATUS)
    mocks.vault.refreshKeychain.mockResolvedValueOnce([])
    fireEvent.click(card('Vault & master password').getByRole('button', { name: 'Refresh' }))
    await flush()

    fireEvent.click(card('Vault & master password').getByRole('button', { name: 'Change master password' }))
    expect(mocks.vault.requestSudo).toHaveBeenLastCalledWith(
      expect.objectContaining({ intent: 'change-masterpass', reason: 'Change your master password' }),
    )
    const changeOptions = mocks.vault.requestSudo.mock.calls.at(-1)![0]
    act(() => changeOptions.onSuccess())
    expect(card('Vault & master password').getByText('Master password updated.')).toBeInTheDocument()
  })

  it('enables managed unlock through ready mek, vault readiness, sudo, and error paths', async () => {
    mocks.vault.status = { ...BASE_STATUS, personalKeychain: true, managed: false, legacy: true, mode: 'personal' }
    const mek = new Uint8Array([9, 8, 7])
    mocks.vault.mek = mek
    const view = renderSettings()
    await flush()

    const managedCard = () => card('Managed unlock')
    const switchButton = () => managedCard().getByRole('switch', { name: 'Managed unlock' })

    mocks.bytesToBase64.mockImplementation((bytes: Uint8Array) => `b64-${bytes[0]}`)
    fireEvent.click(switchButton())
    await flush()
    expect(mocks.bytesToBase64).toHaveBeenCalledWith(mek)
    expect(mocks.enableManagedConvenience).toHaveBeenCalledWith({
      data: { rawUserMekBase64: 'b64-9' },
    })
    expect(managedCard().getByText('Managed unlock enabled.')).toBeInTheDocument()

    mocks.enableManagedConvenience.mockRejectedValueOnce(new Error('enable failed'))
    fireEvent.click(switchButton())
    await flush()
    expect(managedCard().getByText('enable failed')).toBeInTheDocument()

    mocks.enableManagedConvenience.mockRejectedValueOnce('enable bad')
    fireEvent.click(switchButton())
    await flush()
    expect(managedCard().getByText('Could not enable managed unlock')).toBeInTheDocument()

    const enableDeferred = deferred<void>()
    mocks.enableManagedConvenience.mockReturnValueOnce(enableDeferred.promise)
    fireEvent.click(switchButton())
    expect(managedCard().queryByText('Managed unlock enabled.')).not.toBeInTheDocument()
    fireEvent.click(switchButton())
    expect(mocks.enableManagedConvenience).toHaveBeenCalledTimes(4)
    await act(async () => {
      enableDeferred.resolve()
    })
    await flush()

    mocks.vault.mek = null
    view.rerender(
      <SecuritySettings userId="user-1" hasTeamsAccess={false} onOpenSecurityManager={mocks.onOpenSecurityManager} />,
    )
    await flush()
    const readyBytes = new Uint8Array([4, 5, 6])
    mocks.vault.ensureVaultReadyForUse.mockResolvedValueOnce(readyBytes)
    fireEvent.click(switchButton())
    await flush()
    expect(mocks.bytesToBase64).toHaveBeenLastCalledWith(readyBytes)
    expect(managedCard().getByText('Managed unlock enabled.')).toBeInTheDocument()

    mocks.vault.ensureVaultReadyForUse.mockRejectedValueOnce(new Error('not ready'))
    fireEvent.click(switchButton())
    await flush()
    expect(mocks.vault.requestSudo).toHaveBeenLastCalledWith(
      expect.objectContaining({
        intent: 'unlock',
        reason: 'Unlock your vault to turn on managed unlock',
      }),
    )
    const firstSudo = mocks.vault.requestSudo.mock.calls.at(-1)![0]
    mocks.vault.ensureVaultReadyForUse.mockResolvedValueOnce(new Uint8Array([1]))
    await act(async () => {
      firstSudo.onSuccess()
    })
    await flush()
    expect(mocks.bytesToBase64).toHaveBeenLastCalledWith(new Uint8Array([1]))
    expect(managedCard().getByText('Managed unlock enabled.')).toBeInTheDocument()

    mocks.vault.ensureVaultReadyForUse.mockRejectedValueOnce(new Error('not ready'))
    fireEvent.click(switchButton())
    await flush()
    const secondSudo = mocks.vault.requestSudo.mock.calls.at(-1)![0]
    mocks.vault.ensureVaultReadyForUse.mockResolvedValueOnce(null)
    await act(async () => {
      secondSudo.onSuccess()
    })
    await flush()
    expect(managedCard().getByText('Unlock your vault to enable managed unlock.')).toBeInTheDocument()

    mocks.vault.ensureVaultReadyForUse.mockRejectedValueOnce(new Error('not ready'))
    fireEvent.click(switchButton())
    await flush()
    const thirdSudo = mocks.vault.requestSudo.mock.calls.at(-1)![0]
    mocks.vault.ensureVaultReadyForUse.mockRejectedValueOnce(new Error('still locked'))
    await act(async () => {
      thirdSudo.onSuccess()
    })
    await flush()
    expect(managedCard().getByText('Unlock your vault to enable managed unlock.')).toBeInTheDocument()

    mocks.vault.ensureVaultReadyForUse.mockRejectedValueOnce(new Error('not ready'))
    fireEvent.click(switchButton())
    await flush()
    const fourthSudo = mocks.vault.requestSudo.mock.calls.at(-1)![0]
    act(() => fourthSudo.onCancel())
    await flush()

    mocks.vault.status = {
      ...BASE_STATUS,
      enabled: true,
      managed: false,
      legacy: true,
      personalKeychain: true,
      mode: 'personal',
    }
    view.rerender(
      <SecuritySettings userId="user-1" hasTeamsAccess={false} onOpenSecurityManager={mocks.onOpenSecurityManager} />,
    )
    await flush()
    expect(managedCard().getByText('A sealed managed copy of your key is available to this account.')).toBeInTheDocument()
  })

  it('disables managed unlock with confirmation, busy state, and error handling', async () => {
    mocks.vault.status = {
      ...BASE_STATUS,
      enabled: true,
      managed: false,
      legacy: true,
      personalKeychain: true,
      mode: 'personal',
    }
    renderSettings()
    await flush()

    const managedCard = () => card('Managed unlock')
    const switchButton = () => managedCard().getByRole('switch', { name: 'Managed unlock' })

    fireEvent.click(switchButton())
    expect(managedCard().getByText(/Turn off managed unlock\?/)).toBeInTheDocument()
    fireEvent.click(managedCard().getByRole('button', { name: 'Cancel' }))
    expect(managedCard().queryByText(/Turn off managed unlock\?/)).not.toBeInTheDocument()

    fireEvent.click(switchButton())
    const disableDeferred = deferred<void>()
    mocks.disableManagedConvenience.mockReturnValueOnce(disableDeferred.promise)
    fireEvent.click(managedCard().getByRole('button', { name: 'Yes, turn off managed unlock' }))
    expect(managedCard().getByRole('button', { name: 'Turning off…' })).toBeDisabled()
    expect(managedCard().getByRole('button', { name: 'Cancel' })).toBeDisabled()
    await act(async () => {
      disableDeferred.resolve()
    })
    await flush()
    expect(mocks.disableManagedConvenience).toHaveBeenCalledWith({ data: {} })
    expect(managedCard().getByText('Managed unlock turned off.')).toBeInTheDocument()
    expect(managedCard().queryByText(/Turn off managed unlock\?/)).not.toBeInTheDocument()

    fireEvent.click(switchButton())
    mocks.disableManagedConvenience.mockRejectedValueOnce(new Error('disable failed'))
    fireEvent.click(managedCard().getByRole('button', { name: 'Yes, turn off managed unlock' }))
    await flush()
    expect(managedCard().getByText('disable failed')).toBeInTheDocument()
    expect(managedCard().getByText(/Turn off managed unlock\?/)).toBeInTheDocument()

    mocks.disableManagedConvenience.mockRejectedValueOnce('disable bad')
    fireEvent.click(managedCard().getByRole('button', { name: 'Yes, turn off managed unlock' }))
    await flush()
    expect(managedCard().getByText('Could not turn off managed unlock')).toBeInTheDocument()
  })

  it('loads passkeys with cache, refresh, failures, unsupported browsers, and cancellation', async () => {
    const cachedPasskey = {
      credentialId: 'cached',
      keychainId: null,
      betterAuthId: null,
      name: 'Cached Key',
      transports: ['internal'],
      authPasskey: true,
      hasVaultKey: true,
      hasLogin: true,
      rpId: null,
      prf: false,
      counter: 0,
      deviceType: null,
      backedUp: null,
      aaguid: null,
      createdAt: '2025-03-04T00:00:00.000Z',
    }

    mocks.readCacheSync.mockImplementation((key: string) => {
      if (key === 'settings_passkeys_user-1') return { items: [cachedPasskey] }
      return null
    })
    const initialList = deferred<typeof cachedPasskey[]>()
    const refreshedList = deferred<typeof cachedPasskey[]>()
    mocks.listPasskeys.mockReturnValueOnce(initialList.promise).mockReturnValueOnce(refreshedList.promise)
    renderSettings()
    await flush()
    expect(card('Passkeys').getByText('Cached Key')).toBeInTheDocument()

    mocks.readCacheSync.mockReturnValue(null)
    mocks.writeCache.mockRejectedValueOnce(new Error('write cache failed'))
    await act(async () => {
      initialList.resolve([])
    })
    await flush()
    expect(card('Passkeys').getByText('No passkeys yet. Add one to sign in or unlock your vault with this device.')).toBeInTheDocument()
    expect(mocks.writeCache).toHaveBeenCalledWith('settings_passkeys_user-1', [])

    const refreshButton = card('Passkeys').getByRole('button', { name: 'Refresh' })
    fireEvent.click(refreshButton)
    expect(card('Passkeys').getByRole('button', { name: 'Refresh' })).toBeDisabled()
    await act(async () => {
      refreshedList.resolve([cachedPasskey])
    })
    await flush()
    expect(card('Passkeys').getByText('Cached Key')).toBeInTheDocument()

    mocks.listPasskeys.mockRejectedValueOnce(new Error('list failed'))
    fireEvent.click(card('Passkeys').getByRole('button', { name: 'Refresh' }))
    await flush()
    expect(card('Passkeys').getByText('Could not load your passkeys.')).toBeInTheDocument()
    expect(card('Passkeys').getByText('Cached Key')).toBeInTheDocument()

    mocks.readCacheSync.mockReturnValue(null)
    mocks.listPasskeys.mockRejectedValueOnce(new Error('fresh failure'))
    const fresh = renderSettings()
    await flush()
    expect(within(fresh.container).getByText('Could not load your passkeys.')).toBeInTheDocument()
    expect(within(fresh.container).getByText('No passkeys yet. Add one to sign in or unlock your vault with this device.')).toBeInTheDocument()
  })

  it('shows cached passkeys when loading fails and handles unsupported WebAuthn', async () => {
    const cachedPasskey = {
      credentialId: 'cached',
      keychainId: null,
      betterAuthId: null,
      name: 'Cached Key',
      transports: ['internal'],
      authPasskey: true,
      hasVaultKey: true,
      hasLogin: true,
      rpId: null,
      prf: false,
      counter: 0,
      deviceType: null,
      backedUp: null,
      aaguid: null,
      createdAt: '2025-03-04T00:00:00.000Z',
    }
    mocks.listPasskeys.mockRejectedValueOnce(new Error('load failed'))
    mocks.isWebAuthnSupported.mockReturnValue(false)
    let passkeyReads = 0
    mocks.readCacheSync.mockImplementation((key: string) => {
      if (key === 'settings_passkeys_user-1') {
        passkeyReads += 1
        return passkeyReads === 1 ? null : { items: [cachedPasskey] }
      }
      return null
    })
    renderSettings()
    await flush()

    expect(card('Passkeys').getByText('Cached Key')).toBeInTheDocument()
    expect(card('Passkeys').queryByText('Could not load your passkeys.')).not.toBeInTheDocument()
    expect(card('Passkeys').getByText('Passkeys are not supported in this browser.')).toBeInTheDocument()
    expect(card('Passkeys').queryByRole('button', { name: 'Add a passkey' })).not.toBeInTheDocument()
  })

  it('handles cancelled passkey loads for both success and failure', async () => {
    mocks.listActiveSessions.mockReturnValue(new Promise(() => undefined))
    const successLoad = deferred<never[]>()
    mocks.listPasskeys.mockReturnValueOnce(successLoad.promise)
    const first = renderSettings()
    await flush()
    first.unmount()
    await act(async () => {
      successLoad.resolve([])
    })
    await flush()

    const failLoad = deferred<never[]>()
    mocks.listPasskeys.mockReturnValueOnce(failLoad.promise)
    const second = renderSettings()
    await flush()
    second.unmount()
    await act(async () => {
      failLoad.reject(new Error('late failure'))
    })
    await flush()
    expect(mocks.writeCache).not.toHaveBeenCalledWith('settings_passkeys_user-1', expect.anything())
  })

  it('manages passkey add, rename, sign-in toggles, and deletion flows', async () => {
    const baseRow = {
      keychainId: null as string | null,
      betterAuthId: null,
      rpId: null,
      prf: false,
      counter: 0,
      deviceType: null,
      backedUp: null,
      aaguid: null,
      hasLogin: true,
    }
    const row1 = {
      ...baseRow,
      credentialId: 'cred-1',
      keychainId: 'kc-1',
      name: 'Key One',
      transports: ['internal'],
      authPasskey: true,
      hasVaultKey: true,
      createdAt: '2026-02-03T12:00:00.000Z',
    }
    const row2 = {
      ...baseRow,
      credentialId: 'cred-2',
      keychainId: 'kc-2',
      name: null,
      transports: ['usb'],
      authPasskey: false,
      hasVaultKey: true,
      hasLogin: false,
      createdAt: null,
    }
    const row3 = {
      ...baseRow,
      credentialId: 'cred-3',
      keychainId: null,
      name: 'Phone',
      transports: [],
      authPasskey: true,
      hasVaultKey: false,
      createdAt: '2025-01-01T00:00:00.000Z',
    }
    mocks.listPasskeys.mockResolvedValue([row1, row2, row3])
    mocks.vault.ensureVaultReadyForUse.mockResolvedValue(new Uint8Array([2]))

    renderSettings()
    await flush()

    const rowFor = (name: string) => {
      const element = screen.getByText(name).closest('li')
      if (!element) throw new Error(`No row for ${name}`)
      return element
    }

    expect(within(rowFor('Key One')).getByText('Sign in')).toBeInTheDocument()
    expect(within(rowFor('Key One')).getByText('Unlock')).toBeInTheDocument()
    expect(within(rowFor('Key One')).getByText(/This device · Added 2026-02-03/)).toBeInTheDocument()
    expect(within(rowFor('Passkey')).getByText('Security key')).toBeInTheDocument()
    expect(within(rowFor('Phone')).getByText(/^Passkey\s*· Added 2025-01-01$/)).toBeInTheDocument()
    expect(within(rowFor('Phone')).getByText('Sign in only. This passkey cannot unlock your vault.')).toBeInTheDocument()

    fireEvent.click(card('Passkeys').getByRole('button', { name: 'Add a passkey' }))
    expect(mocks.passkeySidebarProps).toMatchObject({ open: true, target: { mode: 'add' }, userId: 'user-1' })
    fireEvent.click(screen.getByRole('button', { name: 'mock-passkey-close' }))
    expect(mocks.passkeySidebarProps).toMatchObject({ open: false, target: null })

    fireEvent.click(card('Passkeys').getByRole('button', { name: 'Add a passkey' }))
    fireEvent.click(screen.getByRole('button', { name: 'mock-passkey-saved' }))
    expect(mocks.passkeySidebarProps).toMatchObject({ open: false, target: null })
    expect(card('Passkeys').getByText('Passkey saved.')).toBeInTheDocument()
    await flush()
    expect(mocks.listPasskeys).toHaveBeenCalledTimes(2)

    fireEvent.click(within(rowFor('Key One')).getByRole('button', { name: 'Rename' }))
    expect(mocks.passkeySidebarProps).toMatchObject({
      open: true,
      target: { mode: 'rename', credentialId: 'cred-1', currentName: 'Key One' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'mock-passkey-close' }))

    fireEvent.click(within(rowFor('Passkey')).getByRole('button', { name: 'Rename' }))
    expect(mocks.passkeySidebarProps).toMatchObject({
      open: true,
      target: { mode: 'rename', credentialId: 'cred-2', currentName: '' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'mock-passkey-close' }))

    const row1Switch = within(rowFor('Key One')).getByRole('switch', { name: 'Use this passkey to sign in' })
    const row2Switch = within(rowFor('Passkey')).getByRole('switch', { name: 'Use this passkey to sign in' })

    mocks.vault.refreshKeychain.mockResolvedValueOnce([])
    triggerSwitch(row1Switch, true)
    await flush()
    expect(mocks.updatePasskey).toHaveBeenLastCalledWith({
      data: { credentialId: 'cred-1', authPasskey: true },
    })
    expect(card('Passkeys').getByText('Sign in enabled for this passkey.')).toBeInTheDocument()
    expect(mocks.vault.refreshKeychain).toHaveBeenCalled()

    mocks.vault.refreshKeychain.mockRejectedValueOnce(new Error('refresh failed'))
    triggerSwitch(row1Switch, true)
    await flush()

    mocks.updatePasskey.mockRejectedValueOnce(new Error('update failed'))
    triggerSwitch(row1Switch, true)
    await flush()
    expect(card('Passkeys').getByText('update failed')).toBeInTheDocument()

    mocks.updatePasskey.mockRejectedValueOnce('update bad')
    triggerSwitch(row1Switch, true)
    await flush()
    expect(card('Passkeys').getByText('Could not update sign in for this passkey.')).toBeInTheDocument()

    triggerSwitch(row1Switch, false)
    expect(within(rowFor('Key One')).getByText(/You will not be able to sign in with this passkey anymore/)).toBeInTheDocument()
    fireEvent.click(within(rowFor('Key One')).getByRole('button', { name: 'Keep sign in' }))
    expect(within(rowFor('Key One')).queryByText(/You will not be able to sign in with this passkey anymore/)).not.toBeInTheDocument()

    triggerSwitch(row1Switch, false)
    const loginDeferred = deferred<void>()
    mocks.updatePasskey.mockReturnValueOnce(loginDeferred.promise)
    fireEvent.click(within(rowFor('Key One')).getByRole('button', { name: 'Disable sign in' }))
    expect(within(rowFor('Key One')).getByRole('button', { name: 'Disabling…' })).toBeDisabled()
    triggerSwitch(row1Switch, true)
    expect(mocks.updatePasskey).toHaveBeenCalledTimes(5)
    await act(async () => {
      loginDeferred.resolve()
    })
    await flush()
    expect(card('Passkeys').getByText('Sign in disabled. This passkey can still unlock your vault.')).toBeInTheDocument()
    expect(within(rowFor('Key One')).queryByText(/You will not be able to sign in with this passkey anymore/)).not.toBeInTheDocument()

    triggerSwitch(row2Switch, true)
    await flush()
    expect(mocks.updatePasskey).toHaveBeenLastCalledWith({
      data: { credentialId: 'cred-2', authPasskey: true },
    })

    fireEvent.click(within(rowFor('Key One')).getByRole('button', { name: 'Remove' }))
    expect(within(rowFor('Key One')).getByText(/It will no longer unlock your vault\. It will no longer sign you in\./)).toBeInTheDocument()
    fireEvent.click(within(rowFor('Key One')).getByRole('button', { name: 'Cancel' }))
    expect(within(rowFor('Key One')).queryByText(/Remove this passkey\?/)).not.toBeInTheDocument()

    fireEvent.click(within(rowFor('Passkey')).getByRole('button', { name: 'Remove' }))
    expect(within(rowFor('Passkey')).getByText(/It will no longer unlock your vault\.$/)).toBeInTheDocument()
    mocks.vault.refreshKeychain.mockRejectedValueOnce(new Error('keychain failed'))
    fireEvent.click(within(rowFor('Passkey')).getByRole('button', { name: 'Remove passkey' }))
    await flush()
    expect(mocks.deletePasskey).toHaveBeenLastCalledWith({ data: { credentialId: 'cred-2', keychainId: 'kc-2' } })
    expect(card('Passkeys').getByText('Passkey removed.')).toBeInTheDocument()

    fireEvent.click(within(rowFor('Phone')).getByRole('button', { name: 'Remove' }))
    expect(within(rowFor('Phone')).getByText(/It will no longer sign you in\.$/)).toBeInTheDocument()
    mocks.deletePasskey.mockRejectedValueOnce(new Error('delete failed'))
    fireEvent.click(within(rowFor('Phone')).getByRole('button', { name: 'Remove passkey' }))
    await flush()
    expect(card('Passkeys').getByText('delete failed')).toBeInTheDocument()

    mocks.deletePasskey.mockRejectedValueOnce('delete bad')
    fireEvent.click(within(rowFor('Phone')).getByRole('button', { name: 'Remove passkey' }))
    await flush()
    expect(card('Passkeys').getByText('Could not remove the passkey.')).toBeInTheDocument()

    mocks.deletePasskey.mockResolvedValue(undefined)
    fireEvent.click(within(rowFor('Phone')).getByRole('button', { name: 'Remove passkey' }))
    await flush()
    expect(mocks.deletePasskey).toHaveBeenLastCalledWith({ data: { credentialId: 'cred-3' } })
    expect(card('Passkeys').getByText('Passkey removed.')).toBeInTheDocument()
  })

  it('handles vault-key passkey removal through unlock, sudo cancellation, and retry errors', async () => {
    const row = {
      credentialId: 'cred-vault',
      keychainId: 'kc-vault',
      betterAuthId: null,
      name: 'Vault Key',
      transports: ['internal'],
      authPasskey: true,
      hasVaultKey: true,
      hasLogin: true,
      rpId: null,
      prf: false,
      counter: 0,
      deviceType: null,
      backedUp: null,
      aaguid: null,
      createdAt: '2026-01-01T00:00:00.000Z',
    }
    mocks.listPasskeys.mockResolvedValue([row])
    mocks.vault.ensureVaultReadyForUse.mockResolvedValue(null)
    renderSettings()
    await flush()

    const rowElement = () => screen.getByText('Vault Key').closest('li')!
    const openConfirmAndRemove = async () => {
      fireEvent.click(within(rowElement()).getByRole('button', { name: 'Remove' }))
      fireEvent.click(within(rowElement()).getByRole('button', { name: 'Remove passkey' }))
      await flush()
    }

    await openConfirmAndRemove()
    expect(mocks.vault.requestSudo).toHaveBeenLastCalledWith(
      expect.objectContaining({ reason: 'Unlock your vault to remove this passkey' }),
    )
    const cancelSudo = mocks.vault.requestSudo.mock.calls.at(-1)![0]
    cancelSudo.onCancel()
    await flush()
    expect(within(rowElement()).getByRole('button', { name: 'Remove passkey' })).toBeEnabled()

    mocks.vault.ensureVaultReadyForUse.mockResolvedValueOnce(null)
    fireEvent.click(within(rowElement()).getByRole('button', { name: 'Remove passkey' }))
    await flush()
    const successSudo = mocks.vault.requestSudo.mock.calls.at(-1)![0]
    mocks.vault.ensureVaultReadyForUse.mockResolvedValueOnce(new Uint8Array([8]))
    successSudo.onSuccess()
    await flush()
    expect(mocks.deletePasskey).toHaveBeenCalledWith({
      data: { credentialId: 'cred-vault', keychainId: 'kc-vault' },
    })
    expect(card('Passkeys').getByText('Passkey removed.')).toBeInTheDocument()

    mocks.vault.ensureVaultReadyForUse.mockResolvedValueOnce(null)
    await openConfirmAndRemove()
    const missingSudo = mocks.vault.requestSudo.mock.calls.at(-1)![0]
    mocks.vault.ensureVaultReadyForUse.mockResolvedValueOnce(null)
    missingSudo.onSuccess()
    await flush()
    expect(card('Passkeys').getByText('Unlock your vault to continue.')).toBeInTheDocument()

    mocks.vault.ensureVaultReadyForUse.mockRejectedValueOnce(new Error('locked'))
    await openConfirmAndRemove()
    const rejectedSudo = mocks.vault.requestSudo.mock.calls.at(-1)![0]
    mocks.vault.ensureVaultReadyForUse.mockRejectedValueOnce(new Error('still locked'))
    rejectedSudo.onSuccess()
    await flush()
    expect(card('Passkeys').getByText('Unlock your vault to continue.')).toBeInTheDocument()
  })

  it('loads two-factor state, refreshes, opens sidebar, and toggles passkey preference', async () => {
    const factorsDeferred = deferred<typeof EMPTY_FACTORS>()
    mocks.listCurrentMfaFactors.mockReturnValueOnce(factorsDeferred.promise)
    const view = renderSettings()
    await flush()

    expect(card('Two-factor authentication').getByText('Checking…')).toBeInTheDocument()
    expect(card('Two-factor authentication').getByText('Checking your two-factor setup…')).toBeInTheDocument()
    expect(card('Two-factor authentication').getByRole('button', { name: 'Set up two-factor' })).toBeInTheDocument()
    expect(card('Two-factor authentication').getAllByText('Setup needed')).toHaveLength(2)

    await act(async () => {
      factorsDeferred.resolve({ email: false, totp: true, passkey: true, mfaEnabled: true })
    })
    await flush()
    expect(card('Two-factor authentication').getByText('On')).toBeInTheDocument()
    expect(card('Two-factor authentication').getByText('Two-factor authentication is on')).toBeInTheDocument()
    expect(card('Two-factor authentication').getByText('Active')).toBeInTheDocument()
    expect(card('Two-factor authentication').getByText('Setup needed')).toBeInTheDocument()
    expect(card('Two-factor authentication').getByRole('button', { name: 'Manage two-factor' })).toBeInTheDocument()

    const refreshDeferred = deferred<typeof EMPTY_FACTORS>()
    mocks.listCurrentMfaFactors.mockReturnValueOnce(refreshDeferred.promise)
    fireEvent.click(card('Two-factor authentication').getByRole('button', { name: 'Refresh' }))
    expect(card('Two-factor authentication').getByRole('button', { name: 'Refresh' })).toBeDisabled()
    await act(async () => {
      refreshDeferred.resolve({ email: true, totp: true, passkey: true, mfaEnabled: true })
    })
    await flush()
    expect(card('Two-factor authentication').getAllByText('Active')).toHaveLength(2)
    expect(card('Two-factor authentication').getByText('On')).toBeInTheDocument()

    mocks.listCurrentMfaFactors.mockRejectedValueOnce(new Error('factors failed'))
    fireEvent.click(card('Two-factor authentication').getByRole('button', { name: 'Refresh' }))
    await flush()
    expect(card('Two-factor authentication').getByText('Two-factor authentication is off')).toBeInTheDocument()

    fireEvent.click(card('Two-factor authentication').getByRole('button', { name: 'Set up two-factor' }))
    expect(mocks.twoFactorSidebarProps).toMatchObject({ open: true })
    fireEvent.click(screen.getByRole('button', { name: 'mock-two-factor-close' }))
    expect(mocks.twoFactorSidebarProps).toMatchObject({ open: false })

    fireEvent.click(card('Two-factor authentication').getByRole('button', { name: 'Set up two-factor' }))
    const beforeCalls = mocks.listCurrentMfaFactors.mock.calls.length
    fireEvent.click(screen.getByRole('button', { name: 'mock-two-factor-changed' }))
    await flush()
    expect(mocks.refreshAuthSession).toHaveBeenCalled()
    expect(mocks.listCurrentMfaFactors.mock.calls.length).toBeGreaterThan(beforeCalls)

    const preference = card('Unlock preferences').getByRole('switch', {
      name: 'Ask for a passkey first when unlocking your vault',
    })
    fireEvent.click(preference)
    expect(mocks.vault.setUsePasskeysByDefault).toHaveBeenCalledWith(true)
    mocks.vault.usePasskeysByDefault = true
    view.rerender(
      <SecuritySettings userId="user-1" hasTeamsAccess={false} onOpenSecurityManager={mocks.onOpenSecurityManager} />,
    )
    await flush()
    const preferenceAgain = card('Unlock preferences').getByRole('switch', {
      name: 'Ask for a passkey first when unlocking your vault',
    })
    fireEvent.click(preferenceAgain)
    expect(mocks.vault.setUsePasskeysByDefault).toHaveBeenLastCalledWith(false)
  })

  it('handles cancelled two-factor loads', async () => {
    const pendingSuccess = deferred<typeof EMPTY_FACTORS>()
    mocks.listCurrentMfaFactors.mockReturnValueOnce(pendingSuccess.promise)
    const first = renderSettings()
    await flush()
    first.unmount()
    await act(async () => {
      pendingSuccess.resolve(EMPTY_FACTORS)
    })
    await flush()

    const pendingFailure = deferred<typeof EMPTY_FACTORS>()
    mocks.listCurrentMfaFactors.mockReturnValueOnce(pendingFailure.promise)
    const second = renderSettings()
    await flush()
    second.unmount()
    await act(async () => {
      pendingFailure.reject(new Error('late factors failure'))
    })
    await flush()
  })

  it('loads signed-in devices with cache, refresh, empty state, and cancellations', async () => {
    const cachedSession = {
      id: 'cached',
      createdAt: '2026-01-01T00:00:00.000Z',
      expiresAt: '2026-02-01T00:00:00.000Z',
      ipAddress: null,
      userAgent: 'Cached Browser',
      isCurrent: true,
    }
    mocks.readCacheSync.mockImplementation((key: string) => {
      if (key === 'settings_sessions_user-1') return { items: [cachedSession] }
      return null
    })
    mocks.listActiveSessions.mockRejectedValueOnce(new Error('sessions failed'))
    renderSettings()
    await flush()
    expect(card('Signed-in devices').getByText(/Cached Browser/)).toBeInTheDocument()

    mocks.readCacheSync.mockReturnValue(null)
    mocks.listActiveSessions.mockResolvedValueOnce([])
    fireEvent.click(card('Signed-in devices').getByRole('button', { name: 'Refresh' }))
    await flush()
    expect(card('Signed-in devices').getByText('No active sessions were found.')).toBeInTheDocument()
    expect(card('Signed-in devices').queryByRole('button', { name: 'Sign out others' })).not.toBeInTheDocument()

    const pendingLoad = deferred<never[]>()
    mocks.listActiveSessions.mockReturnValueOnce(pendingLoad.promise)
    fireEvent.click(card('Signed-in devices').getByRole('button', { name: 'Refresh' }))
    expect(card('Signed-in devices').getByRole('button', { name: 'Refresh' })).toBeDisabled()
    await act(async () => {
      pendingLoad.reject(new Error('late sessions failure'))
    })
    await flush()
    expect(card('Signed-in devices').getByText('No active sessions were found.')).toBeInTheDocument()
  })

  it('renders active sessions and handles revoke and revoke-all outcomes', async () => {
    const current = {
      id: 's1',
      createdAt: '2026-05-06T12:00:00.000Z',
      expiresAt: '2026-06-06T12:00:00.000Z',
      ipAddress: '1.2.3.4',
      userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X)',
      isCurrent: true,
    }
    const other = {
      id: 's2',
      createdAt: '2026-05-01T12:00:00.000Z',
      expiresAt: '2026-06-01T12:00:00.000Z',
      ipAddress: null,
      userAgent: 'Chrome 123 on Linux',
      isCurrent: false,
    }
    const unknown = {
      id: 's3',
      createdAt: '2026-04-01T12:00:00.000Z',
      expiresAt: '2026-05-01T12:00:00.000Z',
      ipAddress: null,
      userAgent: null,
      isCurrent: false,
    }
    mocks.listActiveSessions.mockResolvedValue([current, other, unknown])
    mocks.writeCache.mockImplementation((key: string) =>
      key === 'settings_sessions_user-1'
        ? Promise.reject(new Error('cache failed'))
        : Promise.resolve(undefined),
    )
    renderSettings()
    await flush()

    expect(card('Signed-in devices').getByText(/Mozilla\/5\.0 \(Macintosh; Intel · this device/)).toBeInTheDocument()
    expect(card('Signed-in devices').getByText('Started 2026-05-06 · 1.2.3.4')).toBeInTheDocument()
    expect(card('Signed-in devices').getByText('Chrome 123 on')).toBeInTheDocument()
    expect(card('Signed-in devices').getByText('Started 2026-05-01')).toBeInTheDocument()
    expect(card('Signed-in devices').getByText('Unknown device')).toBeInTheDocument()
    expect(card('Signed-in devices').getByText('Current')).toBeInTheDocument()
    expect(mocks.writeCache).toHaveBeenCalledWith('settings_sessions_user-1', [current, other, unknown])

    const rowFor = (text: string) => screen.getByText(text).closest('li')!

    const revokeDeferred = deferred<void>()
    mocks.revokeActiveSession.mockReturnValueOnce(revokeDeferred.promise)
    fireEvent.click(within(rowFor('Chrome 123 on')).getByRole('button', { name: 'Sign out' }))
    expect(within(rowFor('Chrome 123 on')).getByRole('button', { name: 'Signing out…' })).toBeDisabled()
    mocks.listActiveSessions.mockResolvedValue([current])
    await act(async () => {
      revokeDeferred.resolve()
    })
    await flush()
    expect(card('Signed-in devices').queryByText('Chrome 123 on')).not.toBeInTheDocument()
    expect(card('Signed-in devices').queryByRole('button', { name: 'Sign out others' })).not.toBeInTheDocument()

    mocks.listActiveSessions.mockResolvedValue([current, other, unknown])
    fireEvent.click(card('Signed-in devices').getByRole('button', { name: 'Refresh' }))
    await flush()

    mocks.revokeActiveSession.mockRejectedValueOnce(new Error('revoke failed'))
    fireEvent.click(within(rowFor('Chrome 123 on')).getByRole('button', { name: 'Sign out' }))
    await flush()
    expect(card('Signed-in devices').getByText('revoke failed')).toBeInTheDocument()

    mocks.revokeActiveSession.mockRejectedValueOnce('revoke bad')
    fireEvent.click(within(rowFor('Chrome 123 on')).getByRole('button', { name: 'Sign out' }))
    await flush()
    expect(card('Signed-in devices').getByText('Could not sign out that device')).toBeInTheDocument()

    mocks.revokeOtherSessions.mockRejectedValueOnce(new Error('revoke all failed'))
    fireEvent.click(card('Signed-in devices').getByRole('button', { name: 'Sign out others' }))
    await flush()
    expect(card('Signed-in devices').getByText('revoke all failed')).toBeInTheDocument()

    mocks.revokeOtherSessions.mockRejectedValueOnce('revoke all bad')
    fireEvent.click(card('Signed-in devices').getByRole('button', { name: 'Sign out others' }))
    await flush()
    expect(card('Signed-in devices').getByText('Could not sign out other devices')).toBeInTheDocument()

    mocks.vault.ensureVaultReadyForUse.mockResolvedValue(new Uint8Array([1]))
    mocks.revokeOtherSessions.mockResolvedValueOnce({ ok: true })
    fireEvent.click(card('Signed-in devices').getByRole('button', { name: 'Sign out others' }))
    await flush()

    mocks.readCacheSync.mockReturnValue(null)
    mocks.listActiveSessions.mockRejectedValueOnce(new Error('initial failure'))
    const fresh = renderSettings()
    await flush()
    expect(within(fresh.container).getByText('No active sessions were found.')).toBeInTheDocument()
  })

  it('handles cancelled session loads', async () => {
    mocks.listPasskeys.mockReturnValue(new Promise(() => undefined))
    const pendingSuccess = deferred<never[]>()
    mocks.listActiveSessions.mockReturnValueOnce(pendingSuccess.promise)
    const first = renderSettings()
    await flush()
    first.unmount()
    await act(async () => {
      pendingSuccess.resolve([])
    })
    await flush()

    const pendingFailure = deferred<never[]>()
    mocks.listActiveSessions.mockReturnValueOnce(pendingFailure.promise)
    const second = renderSettings()
    await flush()
    second.unmount()
    await act(async () => {
      pendingFailure.reject(new Error('late sessions failure'))
    })
    await flush()
    expect(mocks.writeCache).not.toHaveBeenCalledWith('settings_sessions_user-1', expect.anything())
  })

  it('drives lockdown confirmation through success, retry, cancellation, and errors', async () => {
    renderSettings()
    await flush()

    expect(mocks.panelConfig).not.toBeNull()
    expect(mocks.panelConfig!.open).toBe(false)
    expect(mocks.panelConfig!.config).toMatchObject({
      key: 'account-lockdown',
      width: 460,
      presentation: 'bottom',
      mobileHeight: 66,
    })

    fireEvent.click(card('Lockdown').getByRole('button', { name: 'Turn on lockdown' }))
    expect(mocks.panelConfig!.open).toBe(true)

    const confirmDeferred = deferred<void>()
    mocks.activateAccountLockdown.mockReturnValueOnce(confirmDeferred.promise)
    mocks.refreshShell.mockResolvedValueOnce(undefined)
    const content = render(<>{mocks.panelConfig!.config.render(mocks.api)}</>)
    await flush()

    fireEvent.click(within(content.container).getByRole('button', { name: 'Turn on lockdown' }))
    expect(within(content.container).getByRole('button', { name: 'Locking down…' })).toBeDisabled()
    await act(async () => {
      confirmDeferred.resolve()
    })
    await flush()
    expect(mocks.refreshShell).toHaveBeenCalledWith({ force: true })
    expect(mocks.api.close).toHaveBeenCalledTimes(1)
    expect(mocks.assign).toHaveBeenCalledWith('/app')

    const errorDeferred = deferred<void>()
    mocks.activateAccountLockdown.mockReturnValueOnce(errorDeferred.promise)
    const content2 = render(<>{mocks.panelConfig!.config.render(mocks.api)}</>)
    fireEvent.click(within(content2.container).getByRole('button', { name: 'Turn on lockdown' }))
    await act(async () => {
      errorDeferred.reject(new Error('lockdown failed'))
    })
    await flush()
    expect(within(content2.container).getByText('lockdown failed')).toBeInTheDocument()
    expect(within(content2.container).getByRole('button', { name: 'Turn on lockdown' })).toBeEnabled()

    mocks.activateAccountLockdown.mockRejectedValueOnce('lockdown bad')
    fireEvent.click(within(content2.container).getByRole('button', { name: 'Turn on lockdown' }))
    await flush()
    expect(within(content2.container).getByText('Could not lock down your account.')).toBeInTheDocument()

    mocks.api.close.mockClear()
    fireEvent.click(within(content2.container).getByRole('button', { name: 'Cancel' }))
    expect(mocks.api.close).toHaveBeenCalledTimes(1)

    mocks.api.close.mockClear()
    mocks.assign.mockClear()
    mocks.activateAccountLockdown.mockResolvedValueOnce(undefined)
    mocks.refreshShell.mockRejectedValueOnce(new Error('shell failed'))
    fireEvent.click(within(content2.container).getByRole('button', { name: 'Turn on lockdown' }))
    await flush()
    expect(mocks.api.close).toHaveBeenCalledTimes(1)
    expect(mocks.assign).toHaveBeenCalledWith('/app')

    fireEvent.click(within(content2.container).getByRole('button', { name: 'Close' }))
    expect(mocks.panelConfig!.open).toBe(false)
    act(() => mocks.panelConfig!.config.onClose())
    expect(mocks.panelConfig!.open).toBe(false)
  })

  it('renders security insights for both plan states and survives root refresh failures', async () => {
    mocks.vault.refreshStatus.mockRejectedValueOnce(new Error('status root failed'))
    mocks.vault.refreshKeychain.mockRejectedValueOnce(new Error('keychain root failed'))
    const view = renderSettings({ hasTeamsAccess: false })
    await flush()

    expect(card('Security insights').getByText('Teams')).toBeInTheDocument()
    expect(card('Security insights').getByText('Security insights are available on the Teams plan.')).toBeInTheDocument()
    fireEvent.click(card('Security insights').getByRole('button', { name: /Open Security Manager/ }))
    expect(mocks.onOpenSecurityManager).toHaveBeenCalledTimes(1)

    view.rerender(
      <SecuritySettings userId="user-1" hasTeamsAccess onOpenSecurityManager={mocks.onOpenSecurityManager} />,
    )
    await flush()
    expect(card('Security insights').getByText('Teams unlocked')).toBeInTheDocument()
    expect(card('Security insights').getByText('Included in your plan.')).toBeInTheDocument()
  })
})
