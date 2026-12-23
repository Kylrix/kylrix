// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'

const mocks = vi.hoisted(() => ({
  panelConfig: null as null | {
    key: string
    width: number
    presentation: string
    mobileHeight: number
    onClose: () => void
    render: (api: { close: () => void }) => ReactNode
  },
  panelOpen: false,
  api: { close: vi.fn() },
  routerNavigate: vi.fn(),
  localRows: [] as Array<Record<string, unknown>>,
  ready: true,
  readCache: vi.fn(),
  mergeLocalRows: vi.fn((...args: unknown[]) => [
    ...(args[0] as Array<Record<string, unknown>>),
    ...(args[2] as Array<Record<string, unknown>>),
  ]),
  buildLocalAgentSession: vi.fn(),
  saveLocalAgentSession: vi.fn(),
  buildLocalAgentMessage: vi.fn(),
  saveLocalAgentMessage: vi.fn(),
  enqueuePending: vi.fn(),
  nudgeSync: vi.fn(),
  setName: vi.fn(),
  resetTitle: vi.fn(),
  autoTitle: {
    title: '',
    visible: true,
    isManual: false,
    setTitle: vi.fn(),
    resetTitle: vi.fn(),
  },
}))

vi.mock('@tanstack/react-router', () => ({
  useRouter: () => ({ navigate: mocks.routerNavigate }),
}))

vi.mock('../sidebar/NativeSidebar', () => ({
  useSidebarPanel: (open: boolean, config: NonNullable<typeof mocks.panelConfig>) => {
    mocks.panelOpen = open
    mocks.panelConfig = config
  },
}))

vi.mock('../markdown/MarkdownEditor', () => ({
  MarkdownEditor: ({
    value,
    onChange,
    placeholder,
    minHeight,
    autoFocus,
  }: {
    value: string
    onChange: (value: string) => void
    placeholder?: string
    minHeight?: number
    autoFocus?: boolean
  }) => (
    <textarea
      value={value}
      onChange={(event) => onChange(event.target.value)}
      placeholder={placeholder}
      data-min-height={minHeight}
      data-auto-focus={String(autoFocus)}
    />
  ),
}))

vi.mock('../sidebar/useAutoTitle', () => ({
  TITLE_LIMITS: { agent: 80 },
  useAutoTitle: () => mocks.autoTitle,
}))

vi.mock('../../lib/offline/agent-store', () => ({
  buildLocalAgentSession: mocks.buildLocalAgentSession,
  buildLocalAgentMessage: mocks.buildLocalAgentMessage,
  saveLocalAgentMessage: mocks.saveLocalAgentMessage,
  saveLocalAgentSession: mocks.saveLocalAgentSession,
}))

vi.mock('../../lib/offline/store', () => ({
  readCache: mocks.readCache,
}))

vi.mock('../../lib/local-first/hooks', () => ({
  useLocalRows: () => ({ rows: mocks.localRows, ready: mocks.ready }),
}))

vi.mock('../../lib/local-first/merge', () => ({
  mergeLocalRows: mocks.mergeLocalRows,
}))

vi.mock('../../lib/local-first/queue', () => ({
  enqueuePending: mocks.enqueuePending,
}))

vi.mock('../../lib/local-first/sync', () => ({
  nudgeSync: mocks.nudgeSync,
}))

import { AgentComposer } from './AgentComposer'

const renderPanel = (props: Partial<Parameters<typeof AgentComposer>[0]> = {}) => {
  render(
    <AgentComposer
      open
      onClose={props.onClose ?? vi.fn()}
      signedIn
      workspaceId={props.workspaceId}
      onSelect={props.onSelect}
    />,
  )
  const panel = mocks.panelConfig!
  return render(<>{panel.render(mocks.api)}</>)
}

const flush = async () => {
  await act(async () => {
    await Promise.resolve()
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.panelOpen = false
  mocks.panelConfig = null
  mocks.localRows = []
  mocks.ready = true
  mocks.readCache.mockResolvedValue([])
  mocks.autoTitle = {
    title: '',
    visible: true,
    isManual: false,
    setTitle: vi.fn(),
    resetTitle: vi.fn(),
  }
  mocks.buildLocalAgentSession.mockReturnValue({ id: 'new-id', title: 'New session' })
  mocks.saveLocalAgentSession.mockResolvedValue(undefined)
  mocks.buildLocalAgentMessage.mockReturnValue({ id: 'msg-id', sessionId: 'new-id', body: 'Focus' })
  mocks.saveLocalAgentMessage.mockResolvedValue(undefined)
  mocks.enqueuePending.mockResolvedValue(undefined)
})

describe('AgentComposer', () => {
  it('registers the panel and renders empty/loading states', async () => {
    mocks.ready = false
    const loadingView = renderPanel()
    expect(mocks.panelOpen).toBe(true)
    expect(mocks.panelConfig).toMatchObject({
      key: 'agent-composer',
      width: 440,
      presentation: 'bottom',
      mobileHeight: 88,
    })
    expect(screen.getByText('New Agent')).toBeInTheDocument()
    expect(screen.getByText('Loading sessions...')).toBeInTheDocument()
    expect(screen.getByPlaceholderText('New agent name')).toHaveAttribute('value', '')
    expect(screen.getByPlaceholderText('What should this agent focus on?')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(mocks.api.close).toHaveBeenCalledTimes(2)
    loadingView.unmount()

    mocks.ready = true
    renderPanel()
    expect(screen.getByText('No existing agents yet.')).toBeInTheDocument()
  })

  it('creates a new agent with title and focus, guards duplicate creation, and picks it', async () => {
    mocks.autoTitle.title = '   '
    mocks.autoTitle.isManual = true
    mocks.autoTitle.visible = true
    mocks.readCache.mockRejectedValueOnce(new Error('cache down'))
    const onClose = vi.fn()
    const onSelect = vi.fn()
    render(
      <AgentComposer
        open
        onClose={onClose}
        signedIn
        workspaceId="w1"
        onSelect={onSelect}
      />,
    )
    const panel = mocks.panelConfig!
    render(<>{panel.render(mocks.api)}</>)
    await flush()

    const focus = screen.getByPlaceholderText('What should this agent focus on?')
    fireEvent.change(focus, { target: { value: '  Audit dependencies  ' } })
    let release!: () => void
    mocks.saveLocalAgentSession.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          release = resolve
        }),
    )
    const createButton = screen.getByRole('button', { name: 'Create Agent' })
    act(() => {
      createButton.click()
      createButton.click()
    })
    expect(mocks.buildLocalAgentSession).toHaveBeenCalledTimes(1)
    expect(mocks.buildLocalAgentSession).toHaveBeenCalledWith({
      title: 'New session',
      workspaceId: 'w1',
    })
    expect(screen.getByRole('button', { name: /Saving/ })).toBeDisabled()
    await act(async () => {
      release()
      await Promise.resolve()
    })
    await flush()
    expect(mocks.saveLocalAgentSession).toHaveBeenCalledWith({ id: 'new-id', title: 'New session' })
    expect(mocks.enqueuePending).toHaveBeenCalledWith('agent', 'new-id', 'upsert')
    expect(mocks.buildLocalAgentMessage).toHaveBeenCalledWith('new-id', 'Audit dependencies')
    expect(mocks.saveLocalAgentMessage).toHaveBeenCalledWith({
      id: 'msg-id',
      sessionId: 'new-id',
      body: 'Focus',
    })
    expect(mocks.nudgeSync).toHaveBeenCalled()
    expect(mocks.autoTitle.resetTitle).toHaveBeenCalled()
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(mocks.api.close).toHaveBeenCalledTimes(1)
    expect(onSelect).toHaveBeenCalledWith('new-id')

    fireEvent.change(screen.getByPlaceholderText('New agent name'), { target: { value: 'Custom' } })
    expect(mocks.autoTitle.setTitle).toHaveBeenCalledWith('Custom')
    expect(screen.getByText('Edited')).toBeInTheDocument()
  })

  it('navigates to the new agent without onSelect, omits empty focus, and surfaces errors', async () => {
    mocks.autoTitle.title = '  Planned '
    mocks.autoTitle.isManual = false
    mocks.autoTitle.visible = false
    renderPanel({ workspaceId: null })
    await flush()
    expect(screen.queryByPlaceholderText('New agent name')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Create Agent' }))
    await flush()
    expect(mocks.buildLocalAgentSession).toHaveBeenCalledWith({
      title: 'Planned',
      workspaceId: null,
    })
    expect(mocks.buildLocalAgentMessage).not.toHaveBeenCalled()
    expect(mocks.routerNavigate).toHaveBeenCalledWith({
      to: '/agents/$id',
      params: { id: 'new-id' },
    })

    renderPanel({ workspaceId: 'w2' })
    mocks.saveLocalAgentSession.mockRejectedValueOnce(new Error('disk full'))
    fireEvent.click(screen.getAllByRole('button', { name: 'Create Agent' }).at(-1)!)
    await flush()
    expect(screen.getByText('disk full')).toBeInTheDocument()

    mocks.saveLocalAgentSession.mockRejectedValueOnce('boom')
    fireEvent.click(screen.getAllByRole('button', { name: 'Create Agent' }).at(-1)!)
    await flush()
    expect(screen.getByText('Could not create the agent')).toBeInTheDocument()
  })

  it('lists merged sessions, sorts them, falls back for missing metadata, and picks rows', async () => {
    mocks.autoTitle.visible = false
    mocks.localRows = [
      { id: 'local', title: '', harness: '', isPinned: true, updatedAt: undefined },
    ]
    mocks.readCache.mockResolvedValueOnce([
      { id: 'cached', title: 'Cached', harness: 'claude', isPinned: false, updatedAt: undefined },
      { id: 'newest', title: 'Newest', harness: 'codex', isPinned: false, updatedAt: '2025-02-01T00:00:00Z' },
    ])
    const onSelect = vi.fn()
    renderPanel({ onSelect })
    await flush()

    expect(mocks.mergeLocalRows).toHaveBeenCalledWith(expect.any(Array), [], mocks.localRows)
    const buttons = screen.getAllByRole('button').filter((button) =>
      button.textContent?.includes('Newest') ||
      button.textContent?.includes('Cached') ||
      button.textContent?.includes('Untitled session'),
    )
    expect(buttons[0].textContent).toContain('Newest')
    expect(buttons.map((button) => button.textContent)).toEqual(
      expect.arrayContaining([
        expect.stringContaining('Newest'),
        expect.stringContaining('Cached'),
        expect.stringContaining('Untitled session'),
      ]),
    )
    expect(screen.getByText('kylrix')).toBeInTheDocument()
    fireEvent.click(buttons[0])
    expect(onSelect).toHaveBeenCalledWith('newest')

    const secondView = renderPanel({ onSelect: undefined })
    const localButton = screen.getAllByRole('button').filter((button) =>
      button.textContent?.includes('Untitled session'),
    ).at(-1)!
    fireEvent.click(localButton)
    expect(mocks.routerNavigate).toHaveBeenCalled()
    secondView.unmount()
  })
})
