// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'

vi.mock('./SidebarChrome', () => ({
  SidebarFrame: ({
    title,
    subtitle,
    onClose,
    footer,
    children,
  }: {
    title: string
    subtitle?: string
    onClose: () => void
    footer?: ReactNode
    children?: ReactNode
  }) => (
    <div>
      <h2>{title}</h2>
      <p>{subtitle}</p>
      <button onClick={onClose}>frame-close</button>
      <div>{children}</div>
      <div>{footer}</div>
    </div>
  ),
  SidebarGhostButton: ({
    disabled,
    onClick,
    children,
  }: {
    disabled?: boolean
    onClick: () => void
    children?: ReactNode
  }) => (
    <button disabled={disabled} onClick={onClick}>
      {children}
    </button>
  ),
}))

import { DeleteConfirmSidebar } from './DeleteConfirmSidebar'

describe('DeleteConfirmSidebar', () => {
  it('confirms, closes, and guards duplicate confirmations while busy', async () => {
    let resolve: () => void = () => undefined
    const onConfirm = vi.fn(
      () =>
        new Promise<void>((done) => {
          resolve = done
        }),
    )
    const api = { close: vi.fn() }
    render(
      <DeleteConfirmSidebar
        api={api as never}
        title="My Idea"
        kindLabel="Idea"
        onConfirm={onConfirm}
      />,
    )
    expect(screen.getByRole('heading', { name: 'Move idea to trash?' })).toBeInTheDocument()
    expect(screen.getAllByText('My Idea')).toHaveLength(2)

    const confirm = screen.getByRole('button', { name: 'Move to trash' })
    fireEvent.click(confirm)
    expect(onConfirm).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: 'Moving…' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Moving…' }))
    expect(onConfirm).toHaveBeenCalledTimes(1)

    await act(async () => {
      resolve()
    })
    expect(api.close).toHaveBeenCalledTimes(1)
  })

  it('shows errors and allows retrying', async () => {
    const onConfirm = vi
      .fn()
      .mockRejectedValueOnce(new Error('Network failed'))
      .mockRejectedValueOnce('plain failure')
      .mockResolvedValueOnce(undefined)
    const api = { close: vi.fn() }
    render(
      <DeleteConfirmSidebar
        api={api as never}
        title="Goal"
        kindLabel="GOAL"
        onConfirm={onConfirm}
      />,
    )
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Move to trash' }))
    })
    expect(screen.getByText('Network failed')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Move to trash' })).toBeEnabled()

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Move to trash' }))
    })
    expect(screen.getByText('Could not move this item to trash')).toBeInTheDocument()

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Move to trash' }))
    })
    expect(api.close).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByRole('button', { name: 'frame-close' }))
    expect(api.close).toHaveBeenCalledTimes(2)
  })

  it('closes from the cancel button', () => {
    const api = { close: vi.fn() }
    render(
      <DeleteConfirmSidebar
        api={api as never}
        title="Thing"
        kindLabel="Thing"
        onConfirm={vi.fn()}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(api.close).toHaveBeenCalledTimes(1)
  })
})
