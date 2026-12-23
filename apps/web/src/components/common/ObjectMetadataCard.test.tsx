// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { ObjectMetadataCard } from './ObjectMetadataCard'

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('ObjectMetadataCard', () => {
  it('renders timestamps and workspace fallbacks', () => {
    render(
      <ObjectMetadataCard
        id="obj-1"
        workspaceIds={['', 'ws-from-list']}
        createdAt="2024-01-15T10:30:00Z"
        updatedAt="not-a-date"
        className="extra"
      />,
    )
    expect(screen.getByText('obj-1')).toHaveAttribute('title', 'obj-1')
    expect(screen.getByText('ws-from-list')).toBeInTheDocument()
    expect(screen.getAllByText('—')).toHaveLength(1)
    const created = screen.getByText(/2024/).textContent ?? ''
    expect(created).toMatch(/Jan/)
    expect(document.querySelector('.extra')).toBeTruthy()

    render(<ObjectMetadataCard id="" workspaceIds={[]} />)
    expect(screen.getAllByText('Personal workspace')).toHaveLength(1)
    expect(screen.getByText('Personal workspace')).toBeInTheDocument()
    expect(screen.getAllByText('—').length).toBeGreaterThan(0)
  })

  it('copies values and resets state, and ignores copy failures', async () => {
    const writeText = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('no'))
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    })
    render(<ObjectMetadataCard id="obj-1" workspaceId="ws-1" createdAt="" updatedAt={null} />)
    const copyId = screen.getByRole('button', { name: 'Copy Object ID' })
    await act(async () => {
      fireEvent.click(copyId)
    })
    expect(writeText).toHaveBeenCalledWith('obj-1')
    expect(screen.getByRole('button', { name: 'Object ID copied' })).toHaveAttribute(
      'title',
      'Copied',
    )
    act(() => {
      vi.advanceTimersByTime(1500)
    })
    expect(screen.getByRole('button', { name: 'Copy Object ID' })).toBeInTheDocument()

    const copyWorkspace = screen.getByRole('button', { name: 'Copy Workspace ID' })
    await act(async () => {
      fireEvent.click(copyWorkspace)
    })
    expect(screen.getByRole('button', { name: 'Copy Workspace ID' })).toBeInTheDocument()
  })
})
