// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'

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
  openLogin: vi.fn(),
  navigate: vi.fn(),
  invalidate: vi.fn(),
  createWorkspace: vi.fn(),
  getWorkspaceInvite: vi.fn(),
  listWorkspaceScopedInvites: vi.fn(),
  setActive: vi.fn(),
  workspaces: [] as Array<Record<string, unknown>>,
  active: null as Record<string, unknown> | null,
  writeText: vi.fn(),
}))

vi.mock('@tanstack/react-router', () => ({
  useRouter: () => ({ navigate: mocks.navigate, invalidate: mocks.invalidate }),
}))

vi.mock('../sidebar/NativeSidebar', () => ({
  useSidebarPanel: (_open: boolean, config: NonNullable<typeof mocks.panelConfig>) => {
    mocks.panelConfig = config
  },
}))

vi.mock('../auth/LoginDrawerProvider', () => ({
  useLoginDrawer: () => ({ open: mocks.openLogin }),
}))

vi.mock('../../server/workspaces', () => ({
  createWorkspace: mocks.createWorkspace,
  getWorkspaceInvite: mocks.getWorkspaceInvite,
  listWorkspaceScopedInvites: mocks.listWorkspaceScopedInvites,
}))

vi.mock('../workspace/WorkspaceProvider', () => ({
  useWorkspace: () => ({
    workspaces: mocks.workspaces,
    active: mocks.active,
    setActive: mocks.setActive,
  }),
}))

import { WorkspacesPanel } from './WorkspacesPanel'

type WorkspaceInput = {
  id?: string
  name?: string
  isAgentic?: boolean
  isPersonal?: boolean
  role?: 'owner' | 'member'
  scope?: 'read' | 'write' | 'admin'
  keychainScope?: boolean
  keyScheme?: 'legacy' | 'pending' | 'wdek_v1'
}

const workspace = (overrides: WorkspaceInput = {}) => ({
  id: 'w-1',
  name: 'Alpha',
  description: '',
  isAgentic: false,
  isPersonal: false,
  role: 'owner',
  scope: 'admin',
  keychainScope: true,
  keyScheme: 'wdek_v1',
  ...overrides,
})

const invite = (overrides: Record<string, unknown> = {}) => ({
  kind: 'default',
  id: 'default',
  workspaceId: 'w-1',
  name: 'Invite',
  code: 'default-code',
  label: null,
  scope: 'write',
  keychainScope: false,
  expiresAt: null,
  expired: false,
  createdAt: null,
  createdByYou: true,
  uses: [],
  ...overrides,
})

const scopedInvite = (overrides: Record<string, unknown> = {}) => ({
  ...invite(overrides),
  kind: 'scoped',
  id: 'scoped-1',
  code: 'scoped-code',
  createdAt: '2026-01-01T00:00:00.000Z',
  ...overrides,
})

const flush = async (ticks = 6) => {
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

const renderPanel = (signedIn = true) => {
  const outer = render(
    <WorkspacesPanel open onClose={mocks.onClose} signedIn={signedIn} />,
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

const cardButton = (name: string) => screen.getByText(name).closest('button') as HTMLButtonElement

beforeEach(() => {
  vi.clearAllMocks()
  mocks.panelConfig = null
  mocks.createWorkspace.mockReset()
  mocks.createWorkspace.mockResolvedValue({ id: 'w-new', name: 'New' })
  mocks.getWorkspaceInvite.mockReset()
  mocks.getWorkspaceInvite.mockResolvedValue(invite())
  mocks.listWorkspaceScopedInvites.mockReset()
  mocks.listWorkspaceScopedInvites.mockResolvedValue([])
  mocks.navigate.mockReset()
  mocks.navigate.mockResolvedValue(undefined)
  mocks.invalidate.mockReset()
  mocks.invalidate.mockResolvedValue(undefined)
  mocks.setActive.mockReset()
  mocks.workspaces = []
  mocks.active = null
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: mocks.writeText },
  })
  mocks.writeText.mockReset()
  mocks.writeText.mockResolvedValue(undefined)
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('WorkspacesPanel', () => {
  it('configures the panel, renders workspace variants, chooses workspaces, and opens settings', async () => {
    const active = workspace({ id: 'w-active', name: 'Active Workspace' })
    const variants = [
      workspace({ id: 'w-agent-legacy', name: 'Agent Legacy', isAgentic: true, keyScheme: 'legacy' }),
      workspace({ id: 'w-agent', name: 'Agent New', isAgentic: true, keyScheme: 'pending' }),
      workspace({
        id: 'w-member-personal',
        name: 'Member Personal',
        role: 'member',
        isPersonal: true,
        scope: 'read',
        keychainScope: false,
        keyScheme: 'legacy',
      }),
      workspace({ id: 'w-member', name: 'Member Shared', role: 'member', scope: 'write' }),
      workspace({ id: 'w-personal', name: 'Personal', isPersonal: true }),
      workspace({ id: 'w-legacy', name: 'Legacy Owner', keyScheme: 'legacy' }),
      workspace({ id: 'w-empty-name', name: '' }),
    ]
    mocks.active = active
    mocks.workspaces = [active, ...variants]
    const view = renderPanel()

    expect(mocks.panelConfig).toMatchObject({
      key: 'workspaces',
      width: 380,
      presentation: 'bottom',
      mobileHeight: 60,
      onClose: mocks.onClose,
    })
    expect(screen.getByText('Agent Workspaces')).toBeInTheDocument()
    expect(screen.getByText('8 available — switch, create, or manage')).toBeInTheDocument()
    expect(screen.getByText('Agent workspace · legacy (no workspace key)')).toBeInTheDocument()
    expect(screen.getByText('Agent workspace')).toBeInTheDocument()
    expect(
      screen.getByText('Personal · shared · read · no keychain · legacy'),
    ).toBeInTheDocument()
    expect(screen.getByText('Shared · write')).toBeInTheDocument()
    expect(screen.getByText('Personal workspace')).toBeInTheDocument()
    expect(screen.getByText('Workspace · legacy (no workspace key)')).toBeInTheDocument()
    expect(screen.getAllByText('Workspace')).toHaveLength(2)
    expect(screen.getByText('W')).toBeInTheDocument()
    expect(view.content.container.querySelectorAll('.lucide-bot')).toHaveLength(2)
    expect(view.content.container.querySelectorAll('.lucide-check')).toHaveLength(1)

    const legacyShare = screen
      .getByText('Legacy Owner')
      .closest('div')!
      .querySelector('button[title]') as HTMLButtonElement
    expect(legacyShare).toBeDisabled()
    expect(legacyShare).toHaveAttribute(
      'title',
      'Collaboration is temporarily disabled for legacy workspaces',
    )

    fireEvent.click(cardButton('Active Workspace'))
    expect(mocks.setActive).toHaveBeenCalledWith('w-active')
    expect(mocks.api.close).toHaveBeenCalledWith(undefined)
    expect(mocks.onClose).toHaveBeenCalledTimes(1)

    mocks.api.close.mockClear()
    mocks.onClose.mockClear()
    fireEvent.click(cardButton('Member Shared'))
    expect(mocks.setActive).toHaveBeenCalledWith('w-member')
    expect(mocks.api.close).toHaveBeenCalledWith(undefined)
    expect(mocks.onClose).toHaveBeenCalledTimes(1)

    mocks.api.close.mockClear()
    mocks.onClose.mockClear()
    fireEvent.click(screen.getAllByRole('button', { name: /Settings/ })[0]!)
    expect(mocks.navigate).toHaveBeenCalledWith({
      to: '/settings',
      search: { tab: 'workspace' },
    })
    expect(mocks.api.close).toHaveBeenCalledWith(undefined)
    expect(mocks.onClose).toHaveBeenCalledTimes(1)

    mocks.api.close.mockClear()
    mocks.onClose.mockClear()
    fireEvent.click(screen.getByRole('button', { name: 'Close workspaces' }))
    expect(mocks.api.close).toHaveBeenCalledWith(undefined)
    expect(mocks.onClose).toHaveBeenCalledTimes(1)
    view.unmount()
  })

  it('renders when no workspace is active', () => {
    mocks.active = null
    mocks.workspaces = [workspace({ id: 'w-1', name: 'Alpha' })]
    const view = renderPanel()
    expect(screen.getByText('Alpha')).toBeInTheDocument()
    expect(view.content.container.querySelectorAll('.lucide-check')).toHaveLength(0)
    view.unmount()
  })

  it('shares invites, handles scoped/default selection, and updates copied states', async () => {
    const w1 = workspace({ id: 'w-1', name: 'Alpha' })
    const w2 = workspace({ id: 'w-2', name: 'Beta' })
    const w3 = workspace({ id: 'w-3', name: 'Gamma' })
    const w4 = workspace({ id: 'w-4', name: 'Delta' })
    mocks.workspaces = [w1, w2, w3, w4]
    const view = renderPanel()

    mocks.listWorkspaceScopedInvites.mockResolvedValueOnce([
      scopedInvite({ id: 'expired', code: 'expired-code', expired: true }),
      scopedInvite({ id: 'fresh', code: 'fresh-code', expired: false }),
    ])
    fireEvent.click(screen.getAllByRole('button', { name: 'Share' })[0]!)
    await flush()
    expect(mocks.getWorkspaceInvite).toHaveBeenCalledWith({ data: { workspaceId: 'w-1' } })
    expect(mocks.listWorkspaceScopedInvites).toHaveBeenCalledWith({
      data: { workspaceId: 'w-1' },
    })
    expect(mocks.writeText).toHaveBeenCalledWith(
      `${window.location.origin}/workspace/w-1/fresh-code`,
    )
    expect(screen.getAllByRole('button', { name: 'Link copied' })).toHaveLength(1)
    expect(
      screen.getAllByRole('button', { name: 'Link copied' })[0]!.className,
    ).toContain('border-emerald-500/30')

    act(() => {
      vi.advanceTimersByTime(1000)
    })
    mocks.listWorkspaceScopedInvites.mockRejectedValueOnce(new Error('scoped offline'))
    fireEvent.click(screen.getAllByRole('button', { name: 'Share' })[0]!)
    await flush()
    expect(mocks.writeText).toHaveBeenLastCalledWith(
      `${window.location.origin}/workspace/w-2/default-code`,
    )

    act(() => {
      vi.advanceTimersByTime(1000)
    })
    expect(screen.getByText('Beta')).toBeInTheDocument()
    const shareText = (name: string) =>
      Array.from(
        screen.getByText(name).closest('div')!.querySelectorAll('button'),
      ).find((button) => /Share|Sharing|Link copied/.test(button.textContent ?? ''))!
        .textContent
    expect(shareText('Beta')).toContain('Link copied')
    expect(shareText('Alpha')).toContain('Sharing on')

    act(() => {
      vi.advanceTimersByTime(1000)
    })
    expect(shareText('Alpha')).toContain('Sharing on')
    expect(shareText('Beta')).toContain('Sharing on')

    mocks.listWorkspaceScopedInvites.mockResolvedValueOnce([
      scopedInvite({ id: 'expired-only', code: 'old', expired: true }),
    ])
    mocks.getWorkspaceInvite.mockResolvedValueOnce(invite({ expired: false, code: 'fallback' }))
    fireEvent.click(screen.getAllByRole('button', { name: 'Share' })[0]!)
    await flush()
    expect(mocks.writeText).toHaveBeenLastCalledWith(
      `${window.location.origin}/workspace/w-3/fallback`,
    )

    mocks.listWorkspaceScopedInvites.mockResolvedValueOnce([])
    mocks.getWorkspaceInvite.mockResolvedValueOnce(invite({ expired: true }))
    fireEvent.click(screen.getAllByRole('button', { name: 'Share' })[0]!)
    await flush()
    expect(
      screen.getByText('All invite links are expired. Adjust validity in workspace settings.'),
    ).toBeInTheDocument()

    mocks.listWorkspaceScopedInvites.mockResolvedValueOnce([
      scopedInvite({ id: 'fresh-again', code: 'good-code' }),
    ])
    mocks.getWorkspaceInvite.mockResolvedValueOnce(invite())
    mocks.writeText.mockRejectedValueOnce('denied')
    fireEvent.click(screen.getAllByRole('button', { name: 'Share' })[0]!)
    await flush()
    expect(screen.getByText('Could not create invite link')).toBeInTheDocument()

    mocks.listWorkspaceScopedInvites.mockResolvedValueOnce([
      scopedInvite({ id: 'fresh-clear', code: 'clear-code' }),
    ])
    mocks.getWorkspaceInvite.mockResolvedValueOnce(invite())
    fireEvent.click(screen.getAllByRole('button', { name: 'Share' })[0]!)
    await flush()
    expect(screen.queryByText('Could not create invite link')).not.toBeInTheDocument()
    view.unmount()
  })

  it('creates workspaces with validation, duplicate guards, failures, and auth prompts', async () => {
    mocks.workspaces = [workspace({ id: 'w-1', name: 'Alpha' })]
    const pendingCreate = createDeferred<{ id: string; name: string }>()
    mocks.createWorkspace.mockReturnValueOnce(pendingCreate.promise)
    const view = renderPanel()

    fireEvent.click(screen.getByRole('button', { name: /New agent workspace/ }))
    const nameInput = screen.getByPlaceholderText('Workspace name')
    expect(nameInput).toHaveValue('')
    expect(screen.getByRole('button', { name: 'Create' })).toBeDisabled()

    fireEvent.submit(nameInput.closest('form')!)
    expect(mocks.createWorkspace).not.toHaveBeenCalled()

    fireEvent.change(nameInput, { target: { value: '  New WS  ' } })
    expect(screen.getByRole('button', { name: 'Create' })).toBeEnabled()
    act(() => {
      fireEvent.submit(nameInput.closest('form')!)
      fireEvent.submit(nameInput.closest('form')!)
    })
    expect(mocks.createWorkspace).toHaveBeenCalledTimes(1)
    expect(mocks.createWorkspace).toHaveBeenCalledWith({ data: { name: 'New WS' } })
    expect(screen.getByRole('button', { name: 'Creating...' })).toBeDisabled()

    await act(async () => {
      pendingCreate.resolve({ id: 'w-new', name: 'New WS' })
      await Promise.resolve()
      await Promise.resolve()
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(mocks.navigate).not.toHaveBeenCalled()
    expect(mocks.invalidate).toHaveBeenCalledTimes(1)
    expect(mocks.setActive).toHaveBeenCalledWith('w-new')
    expect(mocks.api.close).toHaveBeenCalledWith(undefined)
    expect(mocks.onClose).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: /New agent workspace/ })).toBeInTheDocument()

    mocks.createWorkspace.mockRejectedValueOnce(new Error('offline'))
    fireEvent.click(screen.getByRole('button', { name: /New agent workspace/ }))
    fireEvent.change(screen.getByPlaceholderText('Workspace name'), {
      target: { value: 'Retry WS' },
    })
    await act(async () => {
      fireEvent.submit(screen.getByPlaceholderText('Workspace name').closest('form')!)
      await Promise.resolve()
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(
      screen.getByText('Workspaces need a connection. Try again when you are back online.'),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Create' })).toBeEnabled()

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.getByRole('button', { name: /New agent workspace/ })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /New agent workspace/ }))
    expect(screen.queryByText(/Workspaces need a connection/)).not.toBeInTheDocument()
    view.unmount()

    mocks.api.close.mockClear()
    mocks.onClose.mockClear()
    mocks.openLogin.mockClear()
    mocks.createWorkspace.mockClear()
    const signedOut = renderPanel(false)
    fireEvent.click(screen.getByRole('button', { name: /New agent workspace/ }))
    fireEvent.change(screen.getByPlaceholderText('Workspace name'), {
      target: { value: 'Guest WS' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Create' }))
    expect(mocks.createWorkspace).not.toHaveBeenCalled()
    expect(mocks.openLogin).toHaveBeenCalledTimes(1)
    expect(mocks.api.close).toHaveBeenCalledWith(undefined)
    expect(mocks.onClose).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: /New agent workspace/ })).toBeInTheDocument()
    signedOut.unmount()
  })
})
