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
  onOpenLogin: vi.fn(),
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

import { EcosystemPanel } from './EcosystemPanel'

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

const flush = async (ticks = 8) => {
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
    <EcosystemPanel
      open
      onClose={mocks.onClose}
      signedIn={signedIn}
      onOpenLogin={mocks.onOpenLogin}
    />,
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

const rowFor = (title: string) =>
  screen.getByText(title).closest('[role="button"]') as HTMLElement

const shareButtonFor = (title: string) => {
  const row = rowFor(title)
  const button = Array.from(row.querySelectorAll('button')).find((entry) =>
    /Share agent workspace|Link copied|Only workspace owners|Collaboration is temporarily/.test(
      entry.getAttribute('aria-label') ?? '',
    ),
  ) as HTMLButtonElement
  return button
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers()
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
})

afterEach(() => {
  vi.useRealTimers()
})

describe('EcosystemPanel', () => {
  it('configures the panel, renders workspace variants, and handles row and link actions', () => {
    mocks.workspaces = [
      workspace({ id: 'w-agent-legacy', name: 'Agent Legacy', isAgentic: true, keyScheme: 'legacy' }),
      workspace({ id: 'w-agent', name: 'Agent New', isAgentic: true }),
      workspace({
        id: 'w-member-personal',
        name: 'Member Personal',
        role: 'member',
        isPersonal: true,
        scope: 'read',
        keychainScope: false,
        keyScheme: 'legacy',
      }),
      workspace({
        id: 'w-member-admin',
        name: 'Member Admin',
        role: 'member',
        scope: 'admin',
      }),
      workspace({
        id: 'w-member-legacy',
        name: 'Member Legacy',
        role: 'member',
        scope: 'write',
        keyScheme: 'legacy',
      }),
      workspace({
        id: 'w-member-write',
        name: 'Member Write',
        role: 'member',
        scope: 'write',
      }),
      workspace({ id: 'w-personal', name: 'Personal Owner', isPersonal: true }),
      workspace({ id: 'w-legacy', name: 'Legacy Owner', keyScheme: 'legacy' }),
      workspace({ id: 'w-normal', name: 'Normal Workspace' }),
    ]
    const view = renderPanel()

    expect(mocks.panelConfig).toMatchObject({
      key: 'ecosystem',
      width: 380,
      presentation: 'top',
      mobileHeight: 55,
      onClose: mocks.onClose,
    })
    expect(screen.getByText('Agent Workspaces')).toBeInTheDocument()
    expect(screen.getByText('Agent workspace · legacy (no workspace key)')).toBeInTheDocument()
    expect(screen.getByText('Agent workspace')).toBeInTheDocument()
    expect(
      screen.getByText('Personal · shared · read · no keychain · legacy'),
    ).toBeInTheDocument()
    expect(screen.getByText('Shared · admin')).toBeInTheDocument()
    expect(screen.getByText('Shared · write · legacy')).toBeInTheDocument()
    expect(screen.getByText('Personal workspace')).toBeInTheDocument()
    expect(screen.getByText('Workspace · legacy (no workspace key)')).toBeInTheDocument()
    expect(screen.getByText('Workspace')).toBeInTheDocument()

    expect(
      screen.getAllByRole('button', {
        name: 'Collaboration is temporarily disabled for legacy workspaces',
      }),
    ).toHaveLength(4)
    for (const button of screen.getAllByRole('button', {
      name: 'Collaboration is temporarily disabled for legacy workspaces',
    })) {
      expect(button).toBeDisabled()
    }
    const restricted = screen.getByRole('button', {
      name: 'Only workspace owners and admins can share',
    })
    expect(restricted).toBeDisabled()
    expect(restricted).toHaveAttribute(
      'title',
      'Only workspace owners and admins can share',
    )
    for (const button of screen.getAllByRole('button', { name: 'Share agent workspace' })) {
      expect(button).toBeEnabled()
    }

    fireEvent.click(screen.getByText('Normal Workspace'))
    expect(mocks.setActive).toHaveBeenCalledWith('w-normal')
    expect(mocks.api.close).toHaveBeenCalledWith(undefined)
    expect(mocks.onClose).toHaveBeenCalledTimes(1)

    mocks.setActive.mockClear()
    mocks.api.close.mockClear()
    mocks.onClose.mockClear()
    const normalRow = rowFor('Normal Workspace')
    fireEvent.keyDown(screen.getByText('Normal Workspace'), { key: 'Enter' })
    expect(mocks.setActive).not.toHaveBeenCalled()
    fireEvent.keyDown(normalRow, { key: 'a' })
    expect(mocks.setActive).not.toHaveBeenCalled()
    fireEvent.keyDown(normalRow, { key: 'Enter' })
    expect(mocks.setActive).toHaveBeenCalledWith('w-normal')
    expect(mocks.onClose).toHaveBeenCalledTimes(1)
    mocks.setActive.mockClear()
    mocks.onClose.mockClear()
    fireEvent.keyDown(normalRow, { key: ' ' })
    expect(mocks.setActive).toHaveBeenCalledWith('w-normal')
    expect(mocks.onClose).toHaveBeenCalledTimes(1)

    mocks.setActive.mockClear()
    mocks.navigate.mockClear()
    mocks.api.close.mockClear()
    mocks.onClose.mockClear()
    fireEvent.click(screen.getAllByRole('button', { name: 'Agent workspace settings' })[0]!)
    expect(mocks.navigate).toHaveBeenCalledWith({
      to: '/settings',
      search: { tab: 'workspace' },
    })
    expect(mocks.setActive).not.toHaveBeenCalled()
    expect(mocks.api.close).toHaveBeenCalledWith(undefined)
    expect(mocks.onClose).toHaveBeenCalledTimes(1)

    mocks.api.close.mockClear()
    mocks.onClose.mockClear()
    fireEvent.click(screen.getByRole('button', { name: 'Close ecosystem panel' }))
    expect(mocks.api.close).toHaveBeenCalledWith(undefined)
    expect(mocks.onClose).toHaveBeenCalledTimes(1)

    mocks.api.close.mockClear()
    mocks.onClose.mockClear()
    const github = screen.getByRole('link', { name: 'GitHub' })
    expect(github).toHaveAttribute('href', 'https://github.com/Kylrix/kylrix')
    fireEvent.click(github)
    expect(mocks.api.close).toHaveBeenCalledWith(undefined)
    expect(mocks.onClose).toHaveBeenCalledTimes(1)
    mocks.api.close.mockClear()
    mocks.onClose.mockClear()
    fireEvent.click(screen.getByRole('link', { name: 'Discord' }))
    expect(mocks.api.close).toHaveBeenCalledWith(undefined)
    expect(mocks.onClose).toHaveBeenCalledTimes(1)
    view.unmount()
  })

  it('shares invite links with scope and fallback handling plus copied state timers', async () => {
    const w1 = workspace({ id: 'w-1', name: 'Alpha', role: 'owner', scope: 'admin' })
    const w2 = workspace({ id: 'w-2', name: 'Beta', role: 'owner', scope: 'admin' })
    const w3 = workspace({ id: 'w-3', name: 'Gamma', role: 'owner', scope: 'admin' })
    mocks.workspaces = [w1, w2, w3]
    const view = renderPanel()

    mocks.listWorkspaceScopedInvites.mockResolvedValueOnce([
      scopedInvite({ id: 'expired', code: 'expired-code', expired: true }),
      scopedInvite({ id: 'fresh', code: 'fresh-code', expired: false }),
    ])
    fireEvent.click(shareButtonFor('Alpha'))
    await flush()
    expect(mocks.setActive).not.toHaveBeenCalled()
    expect(mocks.getWorkspaceInvite).toHaveBeenCalledWith({ data: { workspaceId: 'w-1' } })
    expect(mocks.listWorkspaceScopedInvites).toHaveBeenCalledWith({
      data: { workspaceId: 'w-1' },
    })
    expect(mocks.writeText).toHaveBeenCalledWith(
      `${window.location.origin}/workspace/w-1/fresh-code`,
    )
    const copied = shareButtonFor('Alpha')
    expect(copied).toHaveAttribute('aria-label', 'Link copied')
    expect(copied).toHaveAttribute('title', 'Link copied')
    expect(copied.className).toContain('bg-emerald-500/10')

    act(() => {
      vi.advanceTimersByTime(1000)
    })
    mocks.listWorkspaceScopedInvites.mockRejectedValueOnce(new Error('scoped offline'))
    fireEvent.click(shareButtonFor('Beta'))
    await flush()
    expect(mocks.writeText).toHaveBeenLastCalledWith(
      `${window.location.origin}/workspace/w-2/default-code`,
    )
    expect(shareButtonFor('Beta')).toHaveAttribute('aria-label', 'Link copied')
    expect(shareButtonFor('Alpha')).toHaveAttribute('aria-label', 'Share agent workspace')

    act(() => {
      vi.advanceTimersByTime(1000)
    })
    expect(shareButtonFor('Beta')).toHaveAttribute('aria-label', 'Link copied')
    act(() => {
      vi.advanceTimersByTime(1000)
    })
    expect(shareButtonFor('Beta')).toHaveAttribute('aria-label', 'Share agent workspace')

    mocks.listWorkspaceScopedInvites.mockResolvedValueOnce([
      scopedInvite({ id: 'expired-only', expired: true }),
    ])
    mocks.getWorkspaceInvite.mockResolvedValueOnce(invite({ expired: false, code: 'fallback' }))
    fireEvent.click(shareButtonFor('Gamma'))
    await flush()
    expect(mocks.writeText).toHaveBeenLastCalledWith(
      `${window.location.origin}/workspace/w-3/fallback`,
    )

    mocks.listWorkspaceScopedInvites.mockResolvedValueOnce([])
    mocks.getWorkspaceInvite.mockResolvedValueOnce(invite({ expired: true }))
    fireEvent.click(shareButtonFor('Alpha'))
    await flush()
    expect(
      screen.getByText('All invite links are expired. Adjust validity in workspace settings.'),
    ).toBeInTheDocument()

    mocks.listWorkspaceScopedInvites.mockResolvedValueOnce([
      scopedInvite({ id: 'fresh-again', code: 'good-code' }),
    ])
    mocks.getWorkspaceInvite.mockResolvedValueOnce(invite())
    mocks.writeText.mockRejectedValueOnce('denied')
    fireEvent.click(shareButtonFor('Alpha'))
    await flush()
    expect(screen.getByText('Could not create invite link')).toBeInTheDocument()

    mocks.listWorkspaceScopedInvites.mockResolvedValueOnce([
      scopedInvite({ id: 'fresh-clear', code: 'clear-code' }),
    ])
    mocks.getWorkspaceInvite.mockResolvedValueOnce(invite())
    fireEvent.click(shareButtonFor('Alpha'))
    await flush()
    expect(screen.queryByText('Could not create invite link')).not.toBeInTheDocument()
    expect(screen.queryByText(/All invite links are expired/)).not.toBeInTheDocument()
    view.unmount()
  })

  it('creates workspaces with validation, busy guards, failures, and sign-in prompts', async () => {
    mocks.workspaces = [workspace({ id: 'w-1', name: 'Alpha' })]
    const pendingCreate = createDeferred<{ id: string; name: string }>()
    mocks.createWorkspace.mockReturnValueOnce(pendingCreate.promise)
    const view = renderPanel()

    fireEvent.click(screen.getByRole('button', { name: '+ New' }))
    const input = screen.getByPlaceholderText('Workspace name')
    fireEvent.submit(input.closest('form')!)
    expect(mocks.createWorkspace).not.toHaveBeenCalled()

    fireEvent.change(input, { target: { value: '  New WS  ' } })
    expect(screen.getByRole('button', { name: 'Create' })).toBeEnabled()
    fireEvent.submit(input.closest('form')!)
    fireEvent.submit(input.closest('form')!)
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
    expect(mocks.invalidate).toHaveBeenCalledTimes(1)
    expect(mocks.setActive).toHaveBeenCalledWith('w-new')
    expect(mocks.api.close).toHaveBeenCalledWith(undefined)
    expect(mocks.onClose).toHaveBeenCalledTimes(1)
    expect(screen.queryByPlaceholderText('Workspace name')).not.toBeInTheDocument()

    mocks.createWorkspace.mockRejectedValueOnce(new Error('offline'))
    fireEvent.click(screen.getByRole('button', { name: '+ New' }))
    expect(screen.getByPlaceholderText('Workspace name')).toHaveValue('')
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

    fireEvent.click(screen.getByRole('button', { name: '+ New' }))
    expect(screen.queryByPlaceholderText('Workspace name')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '+ New' }))
    expect(screen.queryByText(/Workspaces need a connection/)).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByPlaceholderText('Workspace name')).not.toBeInTheDocument()
    view.unmount()

    mocks.api.close.mockClear()
    mocks.onClose.mockClear()
    mocks.onOpenLogin.mockClear()
    mocks.createWorkspace.mockClear()
    const signedOut = renderPanel(false)
    fireEvent.click(screen.getByRole('button', { name: '+ New' }))
    fireEvent.change(screen.getByPlaceholderText('Workspace name'), {
      target: { value: 'Guest WS' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Create' }))
    expect(mocks.createWorkspace).not.toHaveBeenCalled()
    expect(mocks.onOpenLogin).toHaveBeenCalledTimes(1)
    expect(mocks.api.close).toHaveBeenCalledWith(undefined)
    expect(mocks.onClose).toHaveBeenCalledTimes(1)
    expect(screen.queryByPlaceholderText('Workspace name')).not.toBeInTheDocument()
    signedOut.unmount()
  })

  it('renders active workspaces with accent and share permission variants', () => {
    const activeCases: Array<{
      active: ReturnType<typeof workspace>
      shareLabel: string
      enabled: boolean
      accent: string
    }> = [
      {
        active: workspace({
          id: 'w-active-owner',
          name: 'Active Owner',
          role: 'owner',
          scope: 'admin',
        }),
        shareLabel: 'Share agent workspace',
        enabled: true,
        accent: 'var(--ob-tone-indigo)',
      },
      {
        active: workspace({
          id: 'w-active-agent',
          name: 'Active Agent',
          isAgentic: true,
          role: 'owner',
          scope: 'admin',
        }),
        shareLabel: 'Share agent workspace',
        enabled: true,
        accent: 'var(--ob-tone-indigo-soft)',
      },
      {
        active: workspace({
          id: 'w-active-admin',
          name: 'Active Admin',
          role: 'member',
          scope: 'admin',
        }),
        shareLabel: 'Share agent workspace',
        enabled: true,
        accent: 'var(--ob-tone-indigo)',
      },
      {
        active: workspace({
          id: 'w-active-member',
          name: 'Active Member',
          role: 'member',
          scope: 'write',
        }),
        shareLabel: 'Only workspace owners and admins can share',
        enabled: false,
        accent: 'var(--ob-tone-indigo)',
      },
      {
        active: workspace({
          id: 'w-active-legacy',
          name: 'Active Legacy',
          keyScheme: 'legacy',
        }),
        shareLabel: 'Collaboration is temporarily disabled for legacy workspaces',
        enabled: false,
        accent: 'var(--ob-tone-indigo)',
      },
    ]

    for (const entry of activeCases) {
      mocks.active = entry.active
      mocks.workspaces = [
        entry.active,
        workspace({ id: 'w-other', name: 'Other Workspace', isAgentic: true }),
      ]
      const view = renderPanel()
      expect(rowFor('Other Workspace')).toBeInTheDocument()
      const activeRow = rowFor(entry.active.name)
      expect(activeRow.className).toContain('border-[#6366F1]/30')
      expect(activeRow.querySelector('span[style*="box-shadow"]')).toBeTruthy()
      const share = shareButtonFor(entry.active.name)
      expect(share).toHaveAttribute('aria-label', entry.shareLabel)
      if (entry.enabled) expect(share).toBeEnabled()
      else expect(share).toBeDisabled()
      const dot = activeRow.querySelector('span[style*="box-shadow"]') as HTMLElement
      expect(dot.getAttribute('style')).toContain(entry.accent)
      view.unmount()
    }
  })
})
