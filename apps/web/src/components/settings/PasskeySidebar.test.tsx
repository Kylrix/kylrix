// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'

const mocks = vi.hoisted(() => ({
  panelConfig: null as null | {
    open: boolean
    config: {
      key: string
      width: number
      presentation: string
      mobileHeight: number
      onClose: () => void
      render: (api: { close: () => void }) => ReactNode
    }
  },
  api: { close: vi.fn() },
  requireVaultUnlocked: vi.fn(),
  refreshKeychain: vi.fn(),
  performPasskeyRegistration: vi.fn(),
  isWebAuthnSupported: vi.fn(),
  registerPasskey: vi.fn(),
  updatePasskey: vi.fn(),
  switchProps: null as null | {
    checked: boolean
    disabled?: boolean
    onChange: (checked: boolean) => void
  },
}))

vi.mock('../sidebar/NativeSidebar', () => ({
  useSidebarPanel: (open: boolean, config: NonNullable<typeof mocks.panelConfig>['config']) => {
    mocks.panelConfig = { open, config }
  },
}))

vi.mock('./SidebarChoiceField', () => ({
  SettingsSwitch: (props: NonNullable<typeof mocks.switchProps>) => {
    mocks.switchProps = props
    return (
      <button
        type="button"
        role="switch"
        aria-checked={props.checked}
        aria-label="login-switch"
        disabled={props.disabled}
        onClick={() => props.onChange(!props.checked)}
      />
    )
  },
}))

vi.mock('../vault/VaultSession', () => ({
  useVaultSession: () => ({
    requireVaultUnlocked: mocks.requireVaultUnlocked,
    refreshKeychain: mocks.refreshKeychain,
  }),
}))

vi.mock('../../lib/passkey-client', () => ({
  performPasskeyRegistration: mocks.performPasskeyRegistration,
}))

vi.mock('../../lib/webauthn-utils', () => ({
  isWebAuthnSupported: mocks.isWebAuthnSupported,
}))

vi.mock('../../server/passkeys', () => ({
  registerPasskey: mocks.registerPasskey,
  updatePasskey: mocks.updatePasskey,
}))

import { PasskeySidebar  } from './PasskeySidebar'
import type {PasskeySidebarTarget} from './PasskeySidebar';

const flush = async () => {
  await act(async () => {
    await Promise.resolve()
    await Promise.resolve()
    await Promise.resolve()
  })
}

const renderPanel = (open: boolean, target: PasskeySidebarTarget | null) => {
  const onClose = vi.fn()
  const onSaved = vi.fn()
  const view = render(
    <PasskeySidebar
      open={open}
      target={target}
      userId="user-1"
      onClose={onClose}
      onSaved={onSaved}
    />,
  )
  const panel = mocks.panelConfig!
  const content = render(<>{panel.config.render(mocks.api)}</>)
  return { view, content, onClose, onSaved }
}

const form = () => document.querySelector('form') as HTMLFormElement

beforeEach(() => {
  vi.clearAllMocks()
  mocks.panelConfig = null
  mocks.switchProps = null
  mocks.isWebAuthnSupported.mockReturnValue(true)
  mocks.refreshKeychain.mockResolvedValue([])
  mocks.performPasskeyRegistration.mockResolvedValue({
    registrationResponse: { id: 'cred' },
    expectedChallenge: 'challenge',
    wrappedKey: 'wrapped',
    prfEnabled: true,
  })
  mocks.registerPasskey.mockResolvedValue({ ok: true })
  mocks.updatePasskey.mockResolvedValue({ ok: true })
  mocks.requireVaultUnlocked.mockImplementation(
    (
      _prompt: string,
      onUnlocked: (mek: Uint8Array) => Promise<void> | void,
      onCancel?: () => void,
    ) => {
      (mocks.requireVaultUnlocked as any).pending = { onUnlocked, onCancel }
    },
  ) as unknown as ReturnType<typeof vi.fn> & {
    pending?: {
      onUnlocked: (mek: Uint8Array) => Promise<void> | void
      onCancel?: () => void
    }
  }
  delete (mocks.requireVaultUnlocked as any).pending
})

describe('PasskeySidebar', () => {
  it('registers panel config and handles null targets and closed states', () => {
    const closed = renderPanel(false, null)
    expect(mocks.panelConfig).toMatchObject({
      open: false,
      config: {
        key: 'passkey-edit',
        width: 440,
        presentation: 'bottom',
        mobileHeight: 58,
      },
    })
    expect(mocks.panelConfig?.config.render(mocks.api)).toBeNull()
    closed.content.unmount()
    closed.view.unmount()

    const openNull = renderPanel(true, null)
    expect(mocks.panelConfig?.open).toBe(false)
    expect(mocks.panelConfig?.config.render(mocks.api)).toBeNull()
    openNull.content.unmount()
    openNull.view.unmount()

    const openRename = renderPanel(true, {
      mode: 'rename',
      credentialId: 'cred-1',
      currentName: 'Old Name',
    })
    expect(mocks.panelConfig?.open).toBe(true)
    openRename.content.unmount()
    openRename.view.unmount()
  })

  it('renames a passkey once, handles refresh failures, and reports errors', async () => {
    let resolveUpdate!: (value: { ok: boolean }) => void
    mocks.updatePasskey.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveUpdate = resolve
        }),
    )
    mocks.refreshKeychain.mockRejectedValueOnce(new Error('refresh failed'))
    const first = renderPanel(true, {
      mode: 'rename',
      credentialId: 'cred-1',
      currentName: 'Old Name',
    })
    const { onSaved } = first

    expect(screen.getByText('Rename passkey')).toBeInTheDocument()
    expect(screen.getByDisplayValue('Old Name')).toBeInTheDocument()
    expect(screen.queryByRole('switch')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(mocks.api.close).toHaveBeenCalledTimes(2)
    const input = screen.getByPlaceholderText('e.g. This laptop')
    fireEvent.change(input, { target: { value: '  New Name  ' } })
    expect(screen.getByRole('button', { name: 'Save name' })).toBeEnabled()

    act(() => {
      const element = form()
      element.requestSubmit()
      element.requestSubmit()
    })
    expect(mocks.updatePasskey).toHaveBeenCalledTimes(1)
    expect(mocks.updatePasskey).toHaveBeenCalledWith({
      data: { credentialId: 'cred-1', name: 'New Name' },
    })
    expect(screen.getByRole('button', { name: 'Saving…' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled()

    resolveUpdate({ ok: true })
    await flush()
    expect(mocks.refreshKeychain).toHaveBeenCalledTimes(1)
    expect(onSaved).toHaveBeenCalledWith('Passkey renamed.')
    expect(mocks.api.close).toHaveBeenCalledTimes(3)
    first.content.unmount()
    first.view.unmount()

    mocks.updatePasskey.mockRejectedValueOnce(new Error('duplicate name'))
    const second = renderPanel(true, {
      mode: 'rename',
      credentialId: 'cred-2',
      currentName: 'Second',
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save name' }))
      await Promise.resolve()
    })
    expect(screen.getByText('duplicate name')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save name' })).toBeEnabled()
    second.content.unmount()
    second.view.unmount()

    mocks.updatePasskey.mockRejectedValueOnce('plain failure')
    renderPanel(true, { mode: 'rename', credentialId: 'cred-3', currentName: 'Third' })
    fireEvent.change(screen.getByPlaceholderText('e.g. This laptop'), {
      target: { value: '' },
    })
    fireEvent.submit(form())
    expect(screen.getByText('Give your passkey a name.')).toBeInTheDocument()
    fireEvent.change(screen.getByPlaceholderText('e.g. This laptop'), {
      target: { value: '   ' },
    })
    await act(async () => {
      fireEvent.submit(form())
      fireEvent.change(screen.getByPlaceholderText('e.g. This laptop'), {
        target: { value: 'Valid' },
      })
      fireEvent.submit(form())
      await Promise.resolve()
    })
    expect(screen.getByText('Could not rename the passkey.')).toBeInTheDocument()
  })

  it('validates unsupported browsers and handles vault cancel', () => {
    mocks.isWebAuthnSupported.mockReturnValue(false)
    const unsupported = renderPanel(true, { mode: 'add' })
    expect(screen.getAllByText('Passkeys are not supported in this browser.')).toHaveLength(1)
    expect(screen.getByRole('button', { name: 'Create passkey' })).toBeDisabled()
    expect(screen.queryByRole('button', { name: 'Waiting for your device…' })).not.toBeInTheDocument()

    fireEvent.change(screen.getByPlaceholderText('e.g. This laptop'), {
      target: { value: 'Laptop' },
    })
    fireEvent.submit(form())
    expect(screen.getAllByText('Passkeys are not supported in this browser.')).toHaveLength(2)
    expect(mocks.requireVaultUnlocked).not.toHaveBeenCalled()
    unsupported.content.unmount()
    unsupported.view.unmount()

    mocks.isWebAuthnSupported.mockReturnValue(true)
    const supported = renderPanel(true, { mode: 'add' })
    fireEvent.change(screen.getByPlaceholderText('e.g. This laptop'), {
      target: { value: 'Laptop' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Create passkey' }))
    expect(mocks.requireVaultUnlocked).toHaveBeenCalledTimes(1)
    expect(mocks.requireVaultUnlocked.mock.calls[0][0]).toBe('Unlock your vault to add a passkey')
    expect(screen.getByRole('button', { name: 'Waiting for your device…' })).toBeDisabled()
    act(() => {
      (mocks.requireVaultUnlocked as any).pending?.onCancel?.()
    })
    expect(screen.getByRole('button', { name: 'Create passkey' })).toBeEnabled()
    supported.content.unmount()
    supported.view.unmount()
  })

  it('adds a passkey with registration details and toggled login option', async () => {
    const { onSaved } = renderPanel(true, { mode: 'add' })
    expect(screen.getByText('Add a passkey')).toBeInTheDocument()
    expect(screen.getByDisplayValue('This device')).toBeInTheDocument()
    expect(screen.getByRole('switch')).toHaveAttribute('aria-checked', 'true')
    fireEvent.click(screen.getByRole('switch'))
    expect(screen.getByRole('switch')).toHaveAttribute('aria-checked', 'false')
    expect(mocks.switchProps?.checked).toBe(false)

    fireEvent.change(screen.getByPlaceholderText('e.g. This laptop'), {
      target: { value: '  My laptop  ' },
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Create passkey' }))
    })
    expect(mocks.requireVaultUnlocked).toHaveBeenCalledTimes(1)
    const pending = (mocks.requireVaultUnlocked as any).pending!
    mocks.refreshKeychain.mockRejectedValueOnce(new Error('refresh failed'))
    await act(async () => {
      await pending.onUnlocked(new Uint8Array([1, 2, 3]))
    })
    expect(mocks.performPasskeyRegistration).toHaveBeenCalledWith({
      userId: 'user-1',
      name: 'My laptop',
      mek: new Uint8Array([1, 2, 3]),
    })
    expect(mocks.registerPasskey).toHaveBeenCalledWith({
      data: {
        registrationResponse: { id: 'cred' },
        expectedChallenge: 'challenge',
        hostname: window.location.hostname,
        hostHeader: window.location.host,
        name: 'My laptop',
        useForLogin: false,
        wrappedKey: 'wrapped',
        prf: true,
      },
    })
    expect(onSaved).toHaveBeenCalledWith('Passkey added.')
    expect(mocks.api.close).toHaveBeenCalledTimes(1)
  })

  it('ignores prompt cancellations and reports add failures', async () => {
    const runAdd = async (failure: unknown) => {
      mocks.performPasskeyRegistration.mockRejectedValueOnce(failure)
      const mounted = renderPanel(true, { mode: 'add' })
      fireEvent.change(screen.getByPlaceholderText('e.g. This laptop'), {
        target: { value: 'Laptop' },
      })
      fireEvent.click(screen.getByRole('button', { name: 'Create passkey' }))
      const pending = (mocks.requireVaultUnlocked as any).pending!
      await act(async () => {
        await pending.onUnlocked(new Uint8Array([1]))
      })
      return mounted
    }

    const cancelled = await runAdd(new DOMException('', 'AbortError'))
    expect(screen.queryByText(/Could not add/)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Create passkey' })).toBeEnabled()
    cancelled.content.unmount()
    cancelled.view.unmount()

    const notAllowed = await runAdd(new DOMException('', 'NotAllowedError'))
    expect(screen.queryByText(/Could not add/)).not.toBeInTheDocument()
    notAllowed.content.unmount()
    notAllowed.view.unmount()

    const domOther = await runAdd(new DOMException('User cancelled', 'OtherError'))
    expect(screen.queryByText(/Could not add/)).not.toBeInTheDocument()
    domOther.content.unmount()
    domOther.view.unmount()

    const recordCancel = await runAdd({ name: 'Error', message: 'User dismissed prompt' })
    expect(screen.queryByText(/Could not add/)).not.toBeInTheDocument()
    recordCancel.content.unmount()
    recordCancel.view.unmount()

    const nonString = await runAdd({ name: 123, message: '   ' })
    expect(screen.getByText('Could not add your passkey.')).toBeInTheDocument()
    nonString.content.unmount()
    nonString.view.unmount()

    const nullFailure = await runAdd(null)
    expect(screen.getByText('Could not add your passkey.')).toBeInTheDocument()
    nullFailure.content.unmount()
    nullFailure.view.unmount()

    const errorFailure = await runAdd(new Error('device error'))
    expect(screen.getByText('device error')).toBeInTheDocument()
    errorFailure.content.unmount()
    errorFailure.view.unmount()
  })
})
