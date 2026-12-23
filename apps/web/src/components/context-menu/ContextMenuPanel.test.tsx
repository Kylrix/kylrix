// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { ContextMenuPanel } from './ContextMenuPanel'
import type { ContextMenuItem } from './ContextMenuProvider'

const item = (label: string, extra: Partial<ContextMenuItem> = {}): ContextMenuItem => ({
  label,
  ...extra,
})

describe('ContextMenuPanel', () => {
  it('renders items, handles clicks, keeps open items, and swallows rejection errors', async () => {
    const onCloseAction = vi.fn()
    const onNormal = vi.fn()
    const onKeep = vi.fn()
    const onReject = vi.fn().mockRejectedValue(new Error('boom'))
    const parentClick = vi.fn()
    const items: ContextMenuItem[] = [
      item('Normal', { onClick: onNormal, icon: <span data-testid="icon">i</span> }),
      item('Keep', { onClick: onKeep, keepOpen: true }),
      item('Reject', { onClick: onReject }),
      item('Delete', { variant: 'destructive', onClick: vi.fn() }),
      item('No handler'),
    ]
    const { container } = render(
      <div onClick={parentClick}>
        <ContextMenuPanel onCloseAction={onCloseAction} items={items} title="Menu title" />
      </div>,
    )
    expect(screen.getByText('Menu title')).toBeInTheDocument()
    expect(screen.getByTestId('icon')).toBeInTheDocument()

    fireEvent.click(screen.getByText('Normal'))
    expect(onNormal).toHaveBeenCalledTimes(1)
    expect(onCloseAction).toHaveBeenCalledTimes(1)
    expect(parentClick).not.toHaveBeenCalled()

    fireEvent.click(screen.getByText('Keep'))
    expect(onKeep).toHaveBeenCalledTimes(1)
    expect(onCloseAction).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByText('Reject'))
    await Promise.resolve()
    expect(onReject).toHaveBeenCalledTimes(1)
    expect(onCloseAction).toHaveBeenCalledTimes(2)

    fireEvent.click(screen.getByText('No handler'))
    expect(onCloseAction).toHaveBeenCalledTimes(2)

    fireEvent.click(screen.getByText('Close'))
    expect(onCloseAction).toHaveBeenCalledTimes(3)

    const menu = container.querySelector('[data-kylrix-context-menu]') as HTMLElement
    const contextEvent = new MouseEvent('contextmenu', { bubbles: true, cancelable: true })
    menu.dispatchEvent(contextEvent)
    expect(contextEvent.defaultPrevented).toBe(true)
  })

  it('opens submenus, goes back, and updates items while a submenu is open', () => {
    const onCloseAction = vi.fn()
    const firstSubmenu = [item('Sub A'), item('Sub B')]
    const items: ContextMenuItem[] = [
      item('Parent', { submenu: firstSubmenu }),
      item('Other'),
    ]
    const { rerender } = render(<ContextMenuPanel onCloseAction={onCloseAction} items={items} />)
    fireEvent.click(screen.getByText('Parent'))
    expect(screen.getByText('Sub A')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Back' })).toBeInTheDocument()

    // Unrelated prop update resets to the root menu.
    rerender(<ContextMenuPanel onCloseAction={onCloseAction} items={[item('Fresh')]} />)
    expect(screen.getByText('Fresh')).toBeInTheDocument()
    expect(screen.queryByText('Back')).not.toBeInTheDocument()

    // A matching submenu label sequence is preserved across item updates.
    rerender(<ContextMenuPanel onCloseAction={onCloseAction} items={items} />)
    fireEvent.click(screen.getByText('Parent'))
    const updatedItems: ContextMenuItem[] = [
      item('Parent', { submenu: [item('Sub A'), item('Sub B')], icon: <span>icon</span> }),
    ]
    rerender(<ContextMenuPanel onCloseAction={onCloseAction} items={updatedItems} />)
    expect(screen.getByText('Sub A')).toBeInTheDocument()

    // Parent with a different submenu length also resets.
    rerender(
      <ContextMenuPanel
        onCloseAction={onCloseAction}
        items={[item('Parent', { submenu: [item('Sub A')] })]}
      />,
    )
    expect(screen.queryByText('Sub A')).not.toBeInTheDocument()
    expect(screen.getByText('Parent')).toBeInTheDocument()

    // Going back returns to the root.
    rerender(<ContextMenuPanel onCloseAction={onCloseAction} items={items} />)
    fireEvent.click(screen.getByText('Parent'))
    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    expect(screen.getByText('Other')).toBeInTheDocument()
    expect(screen.queryByText('Sub A')).not.toBeInTheDocument()
  })
})
