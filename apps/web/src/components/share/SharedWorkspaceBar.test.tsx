// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

const mocks = vi.hoisted(() => ({
  openLogin: vi.fn(),
  sidebar: {
    layers: [] as Array<{ key: string }>,
    push: vi.fn(),
    update: vi.fn(),
    close: vi.fn(),
  },
  writeText: vi.fn(),
  mediaMatches: false,
  mediaListeners: [] as Array<() => void>,
}))

vi.mock('../auth/LoginDrawerProvider', () => ({
  useLoginDrawer: () => ({ open: mocks.openLogin }),
}))

vi.mock('../sidebar/NativeSidebar', () => ({
  useNativeSidebar: () => mocks.sidebar,
}))

vi.mock('@tanstack/react-router', () => ({
  Link: ({
    to,
    children,
    className,
  }: {
    to: string
    children: ReactNode
    className?: string
  }) => (
    <a href={to} className={className}>
      {children}
    </a>
  ),
}))

import { SharedWorkspaceBar } from './SharedWorkspaceBar'

const flush = async (ticks = 6) => {
  await act(async () => {
    for (let index = 0; index < ticks; index += 1) await Promise.resolve()
  })
}

const richItem = {
  title: 'Launch plan',
  content: 'Full idea content',
  description: 'Fallback description',
  status: 'Active',
  priority: 'High',
  dueDate: '2026-12-31',
  type: 'idea',
  url: 'https://fallback.example/item',
  fields: [
    { label: 'Owner', value: 'Ada' },
    { label: 'Stage', value: 'Beta' },
  ],
  rawJson: { nested: true },
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  vi.resetAllMocks()
  mocks.mediaMatches = false
  mocks.mediaListeners = []
  mocks.sidebar.layers = []
  vi.stubGlobal('matchMedia', (query: string) => ({
    media: query,
    get matches() {
      return mocks.mediaMatches
    },
    addEventListener: (_event: string, listener: () => void) => {
      mocks.mediaListeners.push(listener)
    },
    removeEventListener: vi.fn(),
  }))
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: (query: string) => ({
      media: query,
      get matches() {
        return mocks.mediaMatches
      },
      addEventListener: (_event: string, listener: () => void) => {
        mocks.mediaListeners.push(listener)
      },
      removeEventListener: vi.fn(),
    }),
  })
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: mocks.writeText },
  })
  mocks.writeText.mockResolvedValue(undefined)
  window.history.replaceState({}, '', '/share/abc')
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  document.body.innerHTML = ''
})

describe('SharedWorkspaceBar', () => {
  it('renders signed-in controls and copies markdown and links with reset timers', async () => {
    render(
      <SharedWorkspaceBar objectType="idea" itemData={richItem} signedIn />,
    )
    expect(screen.getAllByText('Shared idea').length).toBeGreaterThan(0)
    const workspaceLink = screen.getByRole('link', { name: 'Workspace' })
    expect(workspaceLink).toHaveAttribute('href', '/app')
    expect(screen.queryByRole('button', { name: 'Join' })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Copy as Markdown' }))
    await flush()
    const markdown = mocks.writeText.mock.calls[0]![0] as string
    expect(markdown).toContain('# Launch plan')
    expect(markdown).toContain('[Kylrix Shared idea](http://localhost:3000/share/abc)')
    expect(markdown).toContain('> **Status**: Active')
    expect(markdown).toContain('> **Priority**: High')
    expect(markdown).toContain('> **Due Date**: 2026-12-31')
    expect(markdown).toContain('## Details\n\nFull idea content')
    expect(markdown).toContain('## Fields')
    expect(markdown).toContain('- **Owner**: Ada')
    expect(markdown).toContain('- **Stage**: Beta')
    expect(screen.getByText('Copied')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Copy share link' }))
    await flush()
    expect(mocks.writeText).toHaveBeenLastCalledWith('http://localhost:3000/share/abc')
    await act(async () => {
      vi.advanceTimersByTime(1600)
    })
    await act(async () => {
      vi.advanceTimersByTime(201)
    })
    expect(screen.queryByText('Copied')).not.toBeInTheDocument()
  })

  it('copies defaults and falls back to the item URL without content or metadata', async () => {
    render(
      <SharedWorkspaceBar
        objectType="goal"
        itemData={{ description: 'Fallback description', url: 'https://fallback.example/goal' }}
        signedIn={false}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Join' }))
    expect(mocks.openLogin).toHaveBeenCalledTimes(1)

    mocks.writeText.mockRejectedValueOnce(new Error('denied'))
    fireEvent.click(screen.getByRole('button', { name: 'Copy as Markdown' }))
    await flush()
    expect(screen.queryByText('Copied')).not.toBeInTheDocument()

    mocks.writeText.mockRejectedValueOnce(new Error('denied'))
    fireEvent.click(screen.getByRole('button', { name: 'Copy share link' }))
    await flush()
    expect(screen.queryByText('Copied')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Copy as Markdown' }))
    await flush()
    const markdown = mocks.writeText.mock.calls[2]![0] as string
    expect(markdown).toContain('# Shared goal')
    expect(markdown).toContain('## Details\n\nFallback description')
    expect(markdown).not.toContain('Status')
    expect(markdown).not.toContain('Fields')
  })

  it('hides the workspace button when requested and uses item data defaults without fields', async () => {
    render(
      <SharedWorkspaceBar
        objectType="note"
        itemData={{ content: '', title: '' }}
        signedIn={false}
        hideWorkspaceButton
      />,
    )
    expect(screen.queryByRole('button', { name: 'Join' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Workspace' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Copy as Markdown' }))
    await flush()
    const markdown = mocks.writeText.mock.calls[0]![0] as string
    expect(markdown).toContain('# Shared note')
    expect(markdown).not.toContain('## Details')
  })

  it('opens a mobile agent sheet with all snippet formats, copies prompts, and closes it', async () => {
    render(
      <SharedWorkspaceBar objectType="idea" itemData={richItem} signedIn />,
    )
    mocks.sidebar.layers = [{ key: 'existing' }]
    fireEvent.click(screen.getByRole('button', { name: 'Share with Agent' }))
    expect(mocks.sidebar.push).not.toHaveBeenCalled()
    const dialog = screen.getByRole('dialog', { name: 'Share context with an AI agent' })
    expect(within(dialog).getByText('Claude Code, Cursor, Codex, or raw JSON.')).toBeInTheDocument()

    const claude = screen.getByRole('tab', { name: /Claude Code/ })
    expect(claude).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByText(/claude "Read and inspect shared context/)).toBeInTheDocument()
    expect(screen.getByText(/for 'Launch plan'/)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('tab', { name: /Cursor/ }))
    expect(screen.getByText(/Cursor \/ Windsurf Agent Prompt/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('tab', { name: /Codex/ }))
    expect(screen.getByText(/OpenAI Codex \/ Custom Agent Instruction/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('tab', { name: /Raw JSON/ }))
    expect(screen.getByText(/"nested": true/)).toBeInTheDocument()
    expect(screen.getByText(/"status": "Active"/)).toBeInTheDocument()
    expect(screen.getByText(/"content": "Full idea content"/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('tab', { name: /Claude Code/ }))
    expect(screen.getByText(/claude "Read and inspect shared context/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('tab', { name: /Raw JSON/ }))

    fireEvent.click(screen.getByRole('button', { name: 'Copy prompt' }))
    await flush()
    expect(mocks.writeText).toHaveBeenCalledWith(expect.stringContaining('"type": "idea"'))
    expect(screen.getByText('Copied')).toBeInTheDocument()
    await act(async () => {
      vi.advanceTimersByTime(1600)
    })
    expect(screen.getByRole('button', { name: 'Copy prompt' })).toBeInTheDocument()

    mocks.writeText.mockRejectedValueOnce(new Error('blocked'))
    fireEvent.click(screen.getByRole('button', { name: 'Copy prompt' }))
    await flush()
    expect(screen.getByRole('button', { name: 'Copy prompt' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Close agent panel' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Share with Agent' }))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    const overlay = document.body.querySelector('.fixed.inset-0')!
    fireEvent.click(overlay)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('opens a desktop sidebar layer, updates an existing layer, and cleans it up on unmount', async () => {
    mocks.mediaMatches = true
    const first = render(
      <SharedWorkspaceBar objectType="idea" itemData={richItem} signedIn />,
    )
    expect(mocks.mediaListeners).toHaveLength(1)

    fireEvent.click(screen.getByRole('button', { name: 'Share with Agent' }))
    expect(mocks.sidebar.push).toHaveBeenCalledTimes(1)
    const layer = mocks.sidebar.push.mock.calls[0]![0] as {
      key: string
      width: string
      title: string
      render: (api: { close: () => void }) => ReactNode
    }
    expect(layer).toMatchObject({
      key: 'share-agent-panel',
      width: 'detail',
      title: 'Share with Agent',
    })
    const close = vi.fn()
    const panel = render(<>{layer.render({ close })}</>)
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Close agent panel' }))
    expect(close).toHaveBeenCalled()
    panel.unmount()

    mocks.sidebar.layers = [{ key: 'share-agent-panel' }]
    fireEvent.click(screen.getByRole('button', { name: 'Share with Agent' }))
    expect(mocks.sidebar.update).toHaveBeenCalledWith(
      'share-agent-panel',
      expect.objectContaining({ render: expect.any(Function) }),
    )
    first.unmount()
    expect(mocks.sidebar.close).toHaveBeenCalledWith('share-agent-panel')

    vi.resetAllMocks()
    mocks.sidebar.layers = []
    mocks.sidebar.push.mockImplementation((next: { key: string }) => {
      mocks.sidebar.layers = [{ key: next.key }]
    })
    const second = render(
      <SharedWorkspaceBar objectType="idea" itemData={richItem} signedIn />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Share with Agent' }))
    mocks.sidebar.layers = []
    second.unmount()
    expect(mocks.sidebar.close).not.toHaveBeenCalled()
  })

  it('uses desktop sidebar when the media listener marks desktop after the click check is false', async () => {
    mocks.mediaMatches = true
    render(<SharedWorkspaceBar objectType="idea" itemData={richItem} signedIn />)
    expect(mocks.mediaListeners).toHaveLength(1)
    mocks.mediaMatches = false
    fireEvent.click(screen.getByRole('button', { name: 'Share with Agent' }))
    expect(mocks.sidebar.push).toHaveBeenCalledTimes(1)

    mocks.mediaMatches = false
    act(() => {
      for (const listener of mocks.mediaListeners) listener()
    })
    fireEvent.click(screen.getByRole('button', { name: 'Share with Agent' }))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    mocks.sidebar.layers = [{ key: 'share-agent-panel' }]
    mocks.mediaMatches = true
    act(() => {
      for (const listener of mocks.mediaListeners) listener()
    })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('renders agent snippets with minimal object data and null content', async () => {
    mocks.mediaMatches = true
    render(
      <SharedWorkspaceBar
        objectType="event"
        itemData={{ title: '', description: 'Event details', rawJson: { ok: 1 } }}
        signedIn
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Share with Agent' }))
    const layer = mocks.sidebar.push.mock.calls[0]![0] as {
      render: (api: { close: () => void }) => ReactNode
    }
    render(<>{layer.render({ close: vi.fn() })}</>)
    expect(screen.getByRole('dialog').textContent).toContain('# Shared event')
    fireEvent.click(screen.getByRole('tab', { name: /Raw JSON/ }))
    expect(screen.getByText(/"content": "Event details"/)).toBeInTheDocument()
    expect(screen.getByRole('dialog').textContent).toContain('"raw": {')
    expect(screen.getByRole('dialog').textContent).not.toContain('"fields"')

    const absent = render(
      <SharedWorkspaceBar objectType="goal" signedIn />,
    )
    fireEvent.click(within(absent.container).getByRole('button', { name: 'Copy as Markdown' }))
    await flush()
    expect(mocks.writeText).toHaveBeenLastCalledWith(expect.stringContaining('# Shared goal'))

    mocks.sidebar.push.mockClear()
    const noData = render(<SharedWorkspaceBar objectType="goal" signedIn />)
    fireEvent.click(within(noData.container).getByRole('button', { name: 'Share with Agent' }))
    const noDataLayer = mocks.sidebar.push.mock.calls[0]![0] as {
      render: (api: { close: () => void }) => ReactNode
    }
    const panel = render(<>{noDataLayer.render({ close: vi.fn() })}</>)
    fireEvent.click(within(panel.container).getByRole('tab', { name: /Raw JSON/ }))
    expect(within(panel.container).getByRole('dialog').textContent).toContain('"content": null')
    panel.unmount()
  })

  it('supports server-side URL fallback in agent snippets', () => {
    mocks.mediaMatches = true
    render(<SharedWorkspaceBar objectType="idea" itemData={richItem} signedIn />)
    fireEvent.click(screen.getByRole('button', { name: 'Share with Agent' }))
    const layer = mocks.sidebar.push.mock.calls[0]![0] as {
      render: (api: { close: () => void }) => ReactNode
    }
    const renderPanel = (itemData?: typeof richItem) => {
      mocks.sidebar.push.mockClear()
      render(
        <SharedWorkspaceBar
          objectType="idea"
          itemData={itemData}
          signedIn
        />,
      )
      fireEvent.click(screen.getAllByRole('button', { name: 'Share with Agent' }).at(-1)!)
      const nextLayer = mocks.sidebar.push.mock.calls.at(-1)![0] as {
        render: (api: { close: () => void }) => ReactNode
      }
      return nextLayer.render({ close: vi.fn() })
    }
    const withUrl = renderPanel(richItem)
    const withoutUrl = renderPanel(undefined)
    vi.stubGlobal('window', undefined)
    const withUrlHtml = renderToStaticMarkup(withUrl)
    const withoutUrlHtml = renderToStaticMarkup(withoutUrl)
    vi.unstubAllGlobals()
    expect(withUrlHtml).toContain('https://fallback.example/item')
    expect(withoutUrlHtml).toContain('[Kylrix Shared idea]()')
    expect(layer).toBeTruthy()
  })
})
