// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  openMenu: vi.fn(),
  confirmDelete: vi.fn(),
  getMoveItems: vi.fn(),
  getLocalRowSync: vi.fn(),
  readCacheSync: vi.fn(),
  CACHE_BY_KIND: {
    idea: 'idea-cache',
    form: 'form-cache',
    flow: 'flow-cache',
    agent: 'agent-cache',
  } as Record<string, string>,
}))

vi.mock('./ContextMenuProvider', () => ({
  useContextMenu: () => ({ openMenu: mocks.openMenu }),
}))
vi.mock('../sidebar/object-sidebar-context', () => ({
  useObjectSidebar: () => ({ confirmDelete: mocks.confirmDelete }),
}))
vi.mock('./WorkspaceMoveMenu', () => ({
  useWorkspaceMove: () => mocks.getMoveItems,
}))
vi.mock('../../lib/local-first/registry', () => ({
  CACHE_BY_KIND: mocks.CACHE_BY_KIND,
  getLocalRowSync: mocks.getLocalRowSync,
}))
vi.mock('../../lib/offline/store', () => ({
  readCacheSync: mocks.readCacheSync,
}))

import { ObjectOverflowButton } from './ObjectOverflowButton'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.getLocalRowSync.mockReturnValue(null)
  mocks.getMoveItems.mockReturnValue(undefined)
  mocks.readCacheSync.mockReturnValue(null)
})

describe('ObjectOverflowButton', () => {
  it('opens a menu with open, move, and delete actions', () => {
    const parentClick = vi.fn()
    const onOpen = vi.fn()
    const onDelete = vi.fn()
    mocks.getLocalRowSync.mockReturnValue({ id: 'idea-1', workspaceId: 'ws-local' })
    render(
      <div onClick={parentClick}>
        <ObjectOverflowButton
          kind="idea"
          id="idea-1"
          title="My idea"
          onOpen={onOpen}
          onDelete={onDelete}
          iconSize={18}
        />
      </div>,
    )
    const button = screen.getByRole('button', { name: 'More actions' })
    expect(button).toHaveAttribute('title', 'More actions')
    expect(button.disabled).toBe(false)
    fireEvent.click(button)
    expect(parentClick).not.toHaveBeenCalled()
    expect(mocks.openMenu).toHaveBeenCalledTimes(1)
    const config = mocks.openMenu.mock.calls[0][0]
    expect(config.title).toBe('My idea')
    expect(config.items.map((item: { label: string }) => item.label)).toEqual([
      'Open Idea',
      'Move idea to trash',
    ])
    config.items[0].onClick()
    expect(onOpen).toHaveBeenCalledTimes(1)

    config.items[1].onClick()
    expect(mocks.confirmDelete).toHaveBeenCalledWith({
      kind: 'idea',
      id: 'idea-1',
      title: 'My idea',
      onConfirm: onDelete,
    })

    expect(mocks.getMoveItems).toHaveBeenCalledWith({
      kind: 'idea',
      id: 'idea-1',
      title: 'My idea',
      row: { id: 'idea-1', workspaceId: 'ws-local' },
      sourceWorkspaceId: 'ws-local',
    })
  })

  it('resolves detail cache rows and workspace values for form, flow, and agent kinds', () => {
    mocks.readCacheSync.mockImplementation((key: string) => {
      if (key === 'form:f1') {
        return {
          items: [
            { id: 'other', workspaceId: 'ws-other' },
            { id: 'f1', workspaceId: null },
          ],
        }
      }
      if (key === 'flow:fl1') return { items: [{ id: 'fl1', workspaceId: 'ws-flow' }] }
      if (key === 'agent:session:ag1') return { items: [{ id: 'ag1', workspaceId: 12 }] }
      return { items: [] }
    })

    const { rerender } = render(
      <ObjectOverflowButton
        kind="form"
        id="f1"
        title=""
        onDelete={vi.fn()}
        className="custom-trigger"
        disabled={true}
      />,
    )
    let button = screen.getByRole('button', { name: 'More actions' })
    expect(button.className).toBe('custom-trigger')
    expect(button).toBeDisabled()
    fireEvent.click(button)
    expect(mocks.openMenu).not.toHaveBeenCalled()
    rerender(
      <ObjectOverflowButton
        kind="form"
        id="f1"
        title=""
        onDelete={vi.fn()}
        className="custom-trigger"
        disabled={false}
      />,
    )
    button = screen.getByRole('button', { name: 'More actions' })
    fireEvent.click(button)
    expect(mocks.openMenu).toHaveBeenCalledTimes(1)
    expect(mocks.getMoveItems).toHaveBeenLastCalledWith(
      expect.objectContaining({
        row: { id: 'f1', workspaceId: null },
        sourceWorkspaceId: null,
      }),
    )
    const deleteItem = mocks.openMenu.mock.calls[0][0].items.at(-1)
    if (deleteItem?.onClick) {
      deleteItem.onClick()
      expect(mocks.confirmDelete).toHaveBeenCalledWith({
        kind: 'form',
        id: 'f1',
        title: 'Untitled',
        onConfirm: expect.any(Function),
      })
    }

    rerender(<ObjectOverflowButton kind="flow" id="fl1" title="Flow" onDelete={vi.fn()} />)
    expect(mocks.getMoveItems).toHaveBeenLastCalledWith(
      expect.objectContaining({
        row: { id: 'fl1', workspaceId: 'ws-flow' },
        sourceWorkspaceId: 'ws-flow',
      }),
    )

    rerender(<ObjectOverflowButton kind="agent" id="ag1" title="Agent" onDelete={vi.fn()} />)
    expect(mocks.getMoveItems).toHaveBeenLastCalledWith(
      expect.objectContaining({
        row: { id: 'ag1', workspaceId: 12 },
        sourceWorkspaceId: undefined,
      }),
    )

    // Explicit workspace id overrides resolution, including null.
    rerender(
      <ObjectOverflowButton
        kind="idea"
        id="missing"
        title="Idea"
        workspaceId={null}
        onDelete={vi.fn()}
      />,
    )
    expect(mocks.getMoveItems).toHaveBeenLastCalledWith(
      expect.objectContaining({ sourceWorkspaceId: null, row: null }),
    )
  })

  it('falls back to regular cache rows and explicit undefined workspaces', () => {
    mocks.readCacheSync.mockImplementation((key: string) => {
      if (key === 'flow-cache') return { items: [{ id: 'x', workspaceId: 'flow-ws' }] }
      return { items: [] }
    })
    render(
      <ObjectOverflowButton
        kind="flow"
        id="x"
        title="No row"
        onDelete={vi.fn()}
        workspaceId={undefined}
      />,
    )
    expect(mocks.getMoveItems).toHaveBeenLastCalledWith(
      expect.objectContaining({
        row: { id: 'x', workspaceId: 'flow-ws' },
        sourceWorkspaceId: 'flow-ws',
      }),
    )

    mocks.readCacheSync.mockReturnValue({ items: [] })
    mocks.getLocalRowSync.mockReturnValue(null)
    render(<ObjectOverflowButton kind="goal" id="g1" title="Goal" onDelete={vi.fn()} />)
    expect(mocks.getMoveItems).toHaveBeenLastCalledWith(
      expect.objectContaining({ row: null, sourceWorkspaceId: undefined }),
    )
  })
})
