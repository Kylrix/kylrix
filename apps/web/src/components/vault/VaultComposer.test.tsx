// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  onClose: vi.fn(),
  onSaved: vi.fn(),
  close: vi.fn(),
  panelOpen: false,
  panelOptions: null as null | {
    key: string
    width?: number
    presentation?: string
    mobileHeight?: number
    onClose?: () => void
    render: (api: { key: string; close: () => void }) => React.ReactNode
  },
  session: {
    mek: null as Uint8Array | null,
    ensureVaultReadyForUse: vi.fn(),
    requireVaultUnlocked: vi.fn(),
    resolveScopeKey: vi.fn(),
  },
  active: null as null | { id: string; isPersonal?: boolean; role?: string },
  activeWorkspace: {
    id: 'ws-1',
    isPersonal: false,
    role: 'owner',
  },
  ulid: vi.fn(),
  ulidSeq: 1,
  sealFields: vi.fn(),
  workspaceObjectAadsForKey: vi.fn(),
  workspaceKeyMetadataPatch: vi.fn(),
  buildLocalVaultItem: vi.fn(),
  saveLocalVaultItem: vi.fn(),
  enqueuePending: vi.fn(),
  nudgeSync: vi.fn(),
}))

vi.mock('@kylrix/protocol', () => ({
  ulid: mocks.ulid,
}))

vi.mock('../sidebar/NativeSidebar', () => ({
  useSidebarPanel: (
    open: boolean,
    options: {
      key: string
      width?: number
      presentation?: string
      mobileHeight?: number
      onClose?: () => void
      render: (api: { key: string; close: () => void }) => React.ReactNode
    },
  ) => {
    mocks.panelOpen = open
    mocks.panelOptions = options
  },
}))

vi.mock('../markdown/MarkdownEditor', () => ({
  MarkdownEditor: ({
    value,
    onChange,
    placeholder,
  }: {
    value: string
    onChange: (value: string) => void
    placeholder?: string
  }) => (
    <textarea
      aria-label="Notes editor"
      placeholder={placeholder}
      value={value}
      onChange={(event) => onChange(event.target.value)}
    />
  ),
}))

vi.mock('../../lib/vault-crypto', () => ({
  sealFields: mocks.sealFields,
  VAULT_ENCRYPTED_FIELDS: [
    'name',
    'url',
    'username',
    'password',
    'notes',
    'customFields',
    'cardNumber',
    'cardholderName',
    'cardExpiry',
    'cardCVV',
    'cardPIN',
  ],
}))

vi.mock('../../lib/workspace-keys', () => ({
  workspaceKeyMetadataPatch: mocks.workspaceKeyMetadataPatch,
  workspaceObjectAadsForKey: mocks.workspaceObjectAadsForKey,
}))

vi.mock('../../lib/offline/vault-store', () => ({
  buildLocalVaultItem: mocks.buildLocalVaultItem,
  saveLocalVaultItem: mocks.saveLocalVaultItem,
}))

vi.mock('../../lib/local-first/queue', () => ({
  enqueuePending: mocks.enqueuePending,
}))

vi.mock('../../lib/local-first/sync', () => ({
  nudgeSync: mocks.nudgeSync,
}))

vi.mock('../workspace/WorkspaceProvider', () => ({
  useWorkspace: () => ({ active: mocks.active }),
  workspaceScopeId: (workspace: { id: string; isPersonal?: boolean; role?: string } | null) => {
    if (!workspace) return null
    if (workspace.isPersonal && workspace.role === 'owner') return null
    return workspace.id
  },
}))

vi.mock('./VaultSession', () => ({
  useVaultSession: () => mocks.session,
}))

import { VaultComposer } from './VaultComposer'

const flush = async (ticks = 20) => {
  await act(async () => {
    for (let i = 0; i < ticks; i += 1) await Promise.resolve()
  })
}

const deferred = <T,>() => {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

const renderComposer = (overrides?: {
  open?: boolean
  onSaved?: ((...args: unknown[]) => void) | undefined
}) => {
  const open = overrides?.open ?? true
  const onSaved =
    overrides && 'onSaved' in overrides ? overrides.onSaved : mocks.onSaved
  const top = render(
    <VaultComposer open={open} onClose={mocks.onClose} onSaved={onSaved} />,
  )
  if (!open) return { top, content: null, options: mocks.panelOptions, api: null }
  const options = mocks.panelOptions!
  const api = { key: 'vault-composer', close: mocks.close }
  const content = render(<>{options.render(api)}</>)
  return { top, content, options, api }
}

const formOf = (content: ReturnType<typeof renderComposer>['content']) =>
  content!.container.querySelector('form') as HTMLFormElement

const fullEncrypted = {
  encryptedFields: {
    name: 'enc-name',
    username: 'enc-user',
    password: 'enc-pass',
    url: 'enc-url',
    notes: 'enc-notes',
    customFields: 'enc-custom',
    cardNumber: 'enc-card-number',
    cardholderName: 'enc-cardholder',
    cardExpiry: 'enc-expiry',
    cardCVV: 'enc-cvv',
    cardPIN: 'enc-pin',
  },
  wrappedDek: 'wrapped-dek',
}

beforeEach(() => {
  vi.resetAllMocks()
  mocks.panelOpen = false
  mocks.panelOptions = null
  mocks.ulidSeq = 1
  mocks.ulid.mockImplementation(() => `id-${mocks.ulidSeq++}`)
  mocks.session.mek = new Uint8Array([1])
  mocks.session.ensureVaultReadyForUse.mockResolvedValue(undefined)
  mocks.session.requireVaultUnlocked.mockImplementation(
    (_message: string, callback: () => void) => {
      callback()
    },
  )
  mocks.session.resolveScopeKey.mockResolvedValue({
    key: new Uint8Array([2]),
    scheme: 'personal',
    workspaceId: null,
  })
  mocks.active = mocks.activeWorkspace
  mocks.sealFields.mockResolvedValue(fullEncrypted)
  mocks.workspaceObjectAadsForKey.mockReturnValue({ dataAad: 'data-aad', dekAad: 'dek-aad' })
  mocks.workspaceKeyMetadataPatch.mockReturnValue({ keyScheme: 'ws-key', keyId: 'key-1' })
  mocks.buildLocalVaultItem.mockImplementation((input: Record<string, unknown>) => ({
    ...input,
    id: input.id,
  }))
  mocks.saveLocalVaultItem.mockResolvedValue(undefined)
  mocks.enqueuePending.mockResolvedValue(undefined)
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('VaultComposer shell and session effect', () => {
  it('registers panel, renders controls, closes via cancel and close, and ensures vault when mek missing', async () => {
    mocks.session.mek = null
    mocks.session.ensureVaultReadyForUse.mockRejectedValueOnce(new Error('not ready'))
    const { top, content, options, api } = renderComposer()
    expect(mocks.panelOpen).toBe(true)
    expect(options).toMatchObject({
      key: 'vault-composer',
      width: 520,
      presentation: 'bottom',
      mobileHeight: 92,
    })
    expect(screen.getByText('New Secret')).toBeInTheDocument()
    expect(mocks.session.ensureVaultReadyForUse).toHaveBeenCalledTimes(1)
    await flush()

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(api!.close).toHaveBeenCalledTimes(2)
    content!.unmount()
    top.unmount()

    const closed = renderComposer({ open: false })
    expect(closed.content).toBeNull()
    expect(mocks.panelOpen).toBe(false)
    closed.top.unmount()
  })

  it('does not ensure vault when a mek is already present', () => {
    const { content, top } = renderComposer()
    expect(mocks.session.ensureVaultReadyForUse).not.toHaveBeenCalled()
    content!.unmount()
    top.unmount()
  })
})

describe('VaultComposer types, auto title, and custom fields', () => {
  it('switches all vault types and derives titles from each source', () => {
    const { content, top } = renderComposer()
    const notes = () => screen.getByLabelText('Notes editor')
    const title = () => screen.queryByPlaceholderText('Item name')
    expect(title()).not.toBeInTheDocument()

    const username = screen.getByPlaceholderText('username@example.com')
    fireEvent.change(username, { target: { value: 'alice' } })
    expect(title()).toHaveValue('alice')
    fireEvent.change(title() as HTMLInputElement, { target: { value: 'Manual' } })
    expect(title()).toHaveValue('Manual')
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }))
    expect(title()).not.toBeInTheDocument()
    fireEvent.change(screen.getByPlaceholderText('https://example.com'), {
      target: { value: 'https://site' },
    })
    expect(title()).toHaveValue('https://site')
    fireEvent.change(screen.getByPlaceholderText('https://example.com'), {
      target: { value: '' },
    })
    fireEvent.change(notes(), { target: { value: 'Notes title' } })
    expect(title()).toHaveValue('Notes title')
    fireEvent.change(notes(), { target: { value: '' } })
    expect(title()).not.toBeInTheDocument()

    fireEvent.change(username, { target: { value: 'bob' } })
    const password = screen.getByPlaceholderText('••••••••••••')
    fireEvent.change(password, { target: { value: 'secret' } })
    fireEvent.click(screen.getByRole('button', { name: 'Show password' }))
    expect(password).toHaveAttribute('type', 'text')
    fireEvent.click(screen.getByRole('button', { name: 'Hide password' }))
    expect(password).toHaveAttribute('type', 'password')

    fireEvent.click(screen.getByRole('button', { name: 'Password' }))
    expect(screen.getByPlaceholderText('username@example.com')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'API key' }))
    expect(screen.getByPlaceholderText('username@example.com')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Card' }))
    expect(screen.queryByPlaceholderText('username@example.com')).not.toBeInTheDocument()
    expect(screen.getByPlaceholderText('Name on card')).toBeInTheDocument()
    fireEvent.change(screen.getByPlaceholderText('Name on card'), {
      target: { value: '  Jane Doe  ' },
    })
    expect(title()).toHaveValue('Jane Doe')
    fireEvent.change(screen.getByPlaceholderText('Name on card'), {
      target: { value: '   ' },
    })
    fireEvent.change(notes(), { target: { value: 'Card note' } })
    expect(title()).toHaveValue('Card note')
    fireEvent.change(notes(), { target: { value: '' } })
    expect(title()).not.toBeInTheDocument()
    fireEvent.change(screen.getByPlaceholderText('•••• •••• •••• ••••'), {
      target: { value: '4111' },
    })
    fireEvent.change(screen.getByPlaceholderText('MM/YY'), { target: { value: '12/30' } })
    fireEvent.change(screen.getByPlaceholderText('•••'), { target: { value: '123' } })
    fireEvent.change(screen.getByPlaceholderText('Optional'), { target: { value: '9999' } })

    fireEvent.click(screen.getByRole('button', { name: 'Secure note' }))
    expect(screen.getByText('Note content')).toBeInTheDocument()
    expect(screen.getByPlaceholderText('Write your secure note here...')).toBeInTheDocument()
    fireEvent.change(notes(), { target: { value: 'A note title' } })
    expect(title()).toHaveValue('A note title')

    fireEvent.click(screen.getByRole('button', { name: 'Environment bundle' }))
    expect(screen.getByText('Environment variables')).toBeInTheDocument()
    expect(screen.getByText('The first variable name becomes the item title.')).toBeInTheDocument()
    expect(screen.getByPlaceholderText('Optional notes, or paste lines like KEY=value')).toBeInTheDocument()
    expect(screen.getByPlaceholderText('KEY')).toBeInTheDocument()
    fireEvent.change(notes(), { target: { value: 'export API_KEY=abc' } })
    expect(title()).toHaveValue('APIKEY')

    fireEvent.change(screen.getByPlaceholderText('KEY'), {
      target: { value: '  DATABASE_URL  ' },
    })
    fireEvent.change(screen.getByPlaceholderText('Value'), {
      target: { value: 'postgres://' },
    })
    expect(title()).toHaveValue('DATABASEURL')

    fireEvent.click(screen.getByRole('button', { name: 'Add' }))
    expect(screen.getAllByPlaceholderText('KEY')).toHaveLength(2)
    const labels = screen.getAllByPlaceholderText('KEY')
    const values = screen.getAllByPlaceholderText('Value')
    fireEvent.change(labels[1]!, { target: { value: 'SECOND' } })
    fireEvent.change(values[1]!, { target: { value: 'two' } })
    expect(title()).toHaveValue('DATABASEURL')
    fireEvent.click(screen.getAllByRole('button', { name: 'Remove custom field' })[1]!)
    expect(screen.getAllByPlaceholderText('KEY')).toHaveLength(1)

    fireEvent.click(screen.getByRole('button', { name: 'Login' }))
    fireEvent.click(screen.getByRole('button', { name: 'Environment bundle' }))
    expect(screen.getAllByPlaceholderText('KEY')).toHaveLength(1)

    fireEvent.click(screen.getByRole('button', { name: 'Remove custom field' }))
    expect(screen.getByText('Add each environment variable as a key and value, such as DATABASE_URL.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))
    expect(screen.getByPlaceholderText('KEY')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Clear' }))
    expect(screen.getByRole('button', { name: 'Login' })).toBeInTheDocument()
    expect(screen.queryByPlaceholderText('KEY')).not.toBeInTheDocument()
    expect(screen.getByText('Custom fields')).toBeInTheDocument()
    expect(screen.getByText('Add extra fields for recovery codes, API keys, or anything else.')).toBeInTheDocument()
    expect(screen.getByPlaceholderText('Optional notes...')).toBeInTheDocument()
    content!.unmount()
    top.unmount()
  })
})

describe('VaultComposer submit', () => {
  it('seals and saves a login item with custom fields, busy guard, callbacks, and event', async () => {
    const pendingSave = deferred<void>()
    mocks.saveLocalVaultItem.mockReturnValueOnce(pendingSave.promise)
    const changed = vi.fn()
    window.addEventListener('kylrix:vault-changed', changed)
    const { content, top, api } = renderComposer()

    fireEvent.change(screen.getByPlaceholderText('username@example.com'), {
      target: { value: 'alice' },
    })
    fireEvent.change(screen.getByPlaceholderText('••••••••••••'), {
      target: { value: 'secret' },
    })
    fireEvent.change(screen.getByPlaceholderText('https://example.com'), {
      target: { value: 'https://example.com/login' },
    })
    fireEvent.change(screen.getByLabelText('Notes editor'), {
      target: { value: 'login notes' },
    })

    fireEvent.click(screen.getByRole('button', { name: 'Add' }))
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))
    const labels = screen.getAllByPlaceholderText('Label')
    const values = screen.getAllByPlaceholderText('Value')
    fireEvent.change(labels[0]!, { target: { value: ' Recovery  ' } })
    fireEvent.change(values[1]!, { target: { value: ' value two ' } })

    fireEvent.click(screen.getByRole('button', { name: 'Save item' }))
    await flush()
    expect(screen.getByRole('button', { name: 'Saving…' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Clear' })).toBeDisabled()
    fireEvent.submit(formOf(content))
    await flush()
    expect(mocks.sealFields).toHaveBeenCalledTimes(1)

    expect(mocks.session.resolveScopeKey).toHaveBeenCalledWith('ws-1')
    expect(mocks.workspaceObjectAadsForKey).toHaveBeenCalledWith(
      expect.objectContaining({ scheme: 'personal' }),
      'id-4',
      2,
    )
    const sealArgs = mocks.sealFields.mock.calls[0]!
    expect(sealArgs[0]).toMatchObject({
      name: 'alice',
      username: 'alice',
      password: 'secret',
      url: 'https://example.com/login',
      notes: 'login notes',
      customFields: JSON.stringify([
        { id: 'id-1', label: 'Recovery', value: '' },
        { id: 'id-2', label: '', value: ' value two ' },
      ]),
      cardNumber: '',
      cardholderName: '',
      cardExpiry: '',
      cardCVV: '',
      cardPIN: '',
    })
    expect(sealArgs[2]).toEqual(new Uint8Array([2]))
    expect(sealArgs[3]).toBeUndefined()
    expect(sealArgs[4]).toBe('data-aad')
    expect(sealArgs[5]).toBe('dek-aad')

    pendingSave.resolve()
    await flush()
    const metadata = JSON.parse(
      (mocks.buildLocalVaultItem.mock.calls[0]![0] as { metadata: string }).metadata,
    )
    expect(metadata).toEqual({
      itemType: 'login',
      dek: 'wrapped-dek',
      isPublic: false,
      isGuest: false,
      isShared: false,
      keyScheme: 'ws-key',
      keyId: 'key-1',
    })
    expect(mocks.buildLocalVaultItem).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'id-4',
        type: 'login',
        name: 'enc-name',
        dek: 'wrapped-dek',
        workspaceId: 'ws-1',
        fields: {
          username: 'enc-user',
          password: 'enc-pass',
          url: 'enc-url',
          notes: 'enc-notes',
          customFields: 'enc-custom',
          cardNumber: 'enc-card-number',
          cardholderName: 'enc-cardholder',
          cardExpiry: 'enc-expiry',
          cardCVV: 'enc-cvv',
          cardPIN: 'enc-pin',
        },
      }),
    )
    expect(mocks.saveLocalVaultItem).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'id-4' }),
    )
    expect(mocks.enqueuePending).toHaveBeenCalledWith('vault', 'id-4', 'upsert')
    expect(mocks.nudgeSync).toHaveBeenCalledTimes(1)
    expect(changed).toHaveBeenCalledTimes(1)
    expect(mocks.onSaved).toHaveBeenCalledTimes(1)
    expect(api!.close).toHaveBeenCalledTimes(1)
    window.removeEventListener('kylrix:vault-changed', changed)
    content!.unmount()
    top.unmount()
  })

  it('saves a card item without workspace or AADs and falls back when encrypted fields are missing', async () => {
    mocks.active = null
    mocks.workspaceObjectAadsForKey.mockReturnValueOnce(undefined)
    mocks.sealFields.mockResolvedValueOnce({ encryptedFields: {}, wrappedDek: 'wrapped2' })
    mocks.workspaceKeyMetadataPatch.mockReturnValueOnce({})
    const { content, top, api } = renderComposer({ onSaved: undefined })

    fireEvent.click(screen.getByRole('button', { name: 'Card' }))
    fireEvent.change(screen.getByPlaceholderText('Name on card'), {
      target: { value: 'Jane' },
    })
    fireEvent.change(screen.getByPlaceholderText('•••• •••• •••• ••••'), {
      target: { value: '4111' },
    })
    fireEvent.change(screen.getByPlaceholderText('MM/YY'), { target: { value: '12/30' } })
    fireEvent.change(screen.getByPlaceholderText('•••'), { target: { value: '123' } })
    fireEvent.change(screen.getByPlaceholderText('Optional'), { target: { value: '9999' } })
    fireEvent.submit(formOf(content))
    await flush()

    expect(mocks.session.resolveScopeKey).toHaveBeenCalledWith(null)
    const sealArgs = mocks.sealFields.mock.calls[0]!
    expect(sealArgs[0]).toMatchObject({
      name: 'Jane',
      username: '',
      password: '',
      url: '',
      customFields: '',
      cardNumber: '4111',
      cardholderName: 'Jane',
      cardExpiry: '12/30',
      cardCVV: '123',
      cardPIN: '9999',
    })
    expect(sealArgs[4]).toBeUndefined()
    expect(sealArgs[5]).toBeUndefined()
    expect(mocks.workspaceObjectAadsForKey).toHaveBeenCalledWith(
      expect.objectContaining({ scheme: 'personal' }),
      'id-1',
      2,
    )
    expect(mocks.buildLocalVaultItem).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'card',
        name: 'Jane',
        dek: 'wrapped2',
        workspaceId: null,
        fields: {
          username: null,
          password: null,
          url: null,
          notes: null,
          customFields: null,
          cardNumber: null,
          cardholderName: null,
          cardExpiry: null,
          cardCVV: null,
          cardPIN: null,
        },
      }),
    )
    expect(mocks.onSaved).not.toHaveBeenCalled()
    expect(api!.close).toHaveBeenCalledTimes(1)
    content!.unmount()
    top.unmount()
  })

  it('saves password, api_key, note, and env items with expected credential payloads', async () => {
    const scenarios: Array<{
      type: string
      fill: () => void
      expected: Record<string, unknown>
      name: string
      customFields?: string
    }> = [
      {
        type: 'Password',
        fill: () => {
          fireEvent.change(screen.getByPlaceholderText('username@example.com'), {
            target: { value: 'user' },
          })
          fireEvent.change(screen.getByPlaceholderText('••••••••••••'), {
            target: { value: 'pass' },
          })
          fireEvent.change(screen.getByPlaceholderText('https://example.com'), {
            target: { value: 'https://x' },
          })
        },
        expected: { username: 'user', password: 'pass', url: 'https://x' },
        name: 'user',
      },
      {
        type: 'API key',
        fill: () => {
          fireEvent.change(screen.getByPlaceholderText('username@example.com'), {
            target: { value: 'key-name' },
          })
          fireEvent.change(screen.getByPlaceholderText('••••••••••••'), {
            target: { value: 'key-secret' },
          })
        },
        expected: { username: 'key-name', password: 'key-secret', url: '' },
        name: 'key-name',
      },
      {
        type: 'Secure note',
        fill: () => {
          fireEvent.change(screen.getByLabelText('Notes editor'), {
            target: { value: 'Note body' },
          })
        },
        expected: {
          username: '',
          password: '',
          url: '',
          notes: 'Note body',
          customFields: '',
        },
        name: 'Note body',
      },
      {
        type: 'Environment bundle',
        fill: () => {
          fireEvent.change(screen.getByPlaceholderText('KEY'), {
            target: { value: '  DATABASE_URL  ' },
          })
          fireEvent.change(screen.getByPlaceholderText('Value'), {
            target: { value: 'postgres://' },
          })
          fireEvent.change(screen.getByLabelText('Notes editor'), {
            target: { value: 'env notes' },
          })
        },
        expected: {
          username: '',
          password: '',
          url: '',
          notes: 'env notes',
          customFields: JSON.stringify([
            { id: 'id-1', label: 'DATABASE_URL', value: 'postgres://' },
          ]),
        },
        name: 'DATABASEURL',
      },
    ]

    for (const scenario of scenarios) {
      mocks.ulidSeq = 1
      mocks.sealFields.mockResolvedValue({
        encryptedFields: { name: `enc-${scenario.type}` },
        wrappedDek: 'wrapped',
      })
      const { content, top } = renderComposer()
      fireEvent.click(screen.getByRole('button', { name: scenario.type }))
      scenario.fill()
      fireEvent.click(screen.getByRole('button', { name: 'Save item' }))
      await flush()
      const sealArgs = mocks.sealFields.mock.calls.at(-1)!
      expect(sealArgs[0]).toMatchObject(scenario.expected)
      expect(sealArgs[0].name).toBe(scenario.name)
      expect(mocks.buildLocalVaultItem.mock.calls.at(-1)![0]).toMatchObject({
        name: `enc-${scenario.type}`,
      })
      content!.unmount()
      top.unmount()
    }
  })

  it('validates missing title and displays Error and fallback save failures', async () => {
    const { content, top, api } = renderComposer()
    mocks.sealFields.mockClear()
    fireEvent.submit(formOf(content))
    expect(screen.getByText('Give the item a name')).toBeInTheDocument()
    expect(mocks.session.requireVaultUnlocked).not.toHaveBeenCalled()

    fireEvent.change(screen.getByPlaceholderText('username@example.com'), {
      target: { value: 'alice' },
    })
    mocks.sealFields.mockRejectedValueOnce(new Error('seal failed'))
    fireEvent.click(screen.getByRole('button', { name: 'Save item' }))
    await flush()
    expect(screen.getByText('seal failed')).toBeInTheDocument()
    expect(api!.close).not.toHaveBeenCalled()
    expect(mocks.session.requireVaultUnlocked).toHaveBeenCalledWith(
      'Unlock your vault to save a new item',
      expect.any(Function),
    )

    mocks.sealFields.mockResolvedValueOnce(fullEncrypted)
    mocks.saveLocalVaultItem.mockRejectedValueOnce('string failure')
    fireEvent.click(screen.getByRole('button', { name: 'Save item' }))
    await flush()
    expect(screen.getByText('Could not save the item')).toBeInTheDocument()
    expect(api!.close).not.toHaveBeenCalled()
    content!.unmount()
    top.unmount()
  })
})
