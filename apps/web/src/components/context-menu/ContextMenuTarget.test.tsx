// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  consumeClick: vi.fn<() => boolean>(),
  longPressHandlers: { onPointerDown: vi.fn(), onTouchStart: vi.fn() },
}))

vi.mock('./useLongPress', () => ({
  useLongPress: (onLongPress: () => void) => {
    mocks.longPressHandlers.onPointerDown.mockImplementation(onLongPress)
    return { longPressHandlers: mocks.longPressHandlers, consumeClick: mocks.consumeClick }
  },
}))

import { ContextMenuTarget } from './ContextMenuTarget'

beforeEach(() => {
  vi.clearAllMocks()
})

describe('ContextMenuTarget', () => {
  it('opens the menu on long press and consumes the following click', () => {
    const onMenu = vi.fn()
    const onClickCapture = vi.fn()
    const childClick = vi.fn()
    render(
      <ContextMenuTarget onMenu={onMenu} onClickCapture={onClickCapture} data-search-hit="hit">
        <button onClick={childClick}>child</button>
      </ContextMenuTarget>,
    )
    const target = screen.getByText('child').parentElement as HTMLElement
    expect(target).toHaveAttribute('data-search-hit', 'hit')

    fireEvent.pointerDown(target)
    expect(onMenu).toHaveBeenCalledTimes(1)

    mocks.consumeClick.mockReturnValue(true)
    fireEvent.click(screen.getByText('child'))
    expect(onClickCapture).not.toHaveBeenCalled()
    expect(childClick).not.toHaveBeenCalled()

    mocks.consumeClick.mockReturnValue(false)
    fireEvent.click(screen.getByText('child'))
    expect(onClickCapture).toHaveBeenCalledTimes(1)
    expect(childClick).toHaveBeenCalledTimes(1)
  })

  it('handles context menu events with and without a custom handler', () => {
    const onMenu = vi.fn()
    const onContextMenu = vi.fn()
    const parentContextMenu = vi.fn()
    const { rerender } = render(
      <div onContextMenu={parentContextMenu}>
        <ContextMenuTarget onMenu={onMenu} onContextMenu={onContextMenu}>
          content
        </ContextMenuTarget>
      </div>,
    )

    const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true })
    screen.getByText('content').dispatchEvent(event)
    expect(onContextMenu).toHaveBeenCalledTimes(1)
    expect(onMenu).toHaveBeenCalledTimes(1)
    expect(event.defaultPrevented).toBe(true)
    expect(parentContextMenu).not.toHaveBeenCalled()

    rerender(
      <ContextMenuTarget onMenu={onMenu}>
        content
      </ContextMenuTarget>,
    )
    fireEvent.contextMenu(screen.getByText('content'))
    expect(onMenu).toHaveBeenCalledTimes(2)
  })
})
