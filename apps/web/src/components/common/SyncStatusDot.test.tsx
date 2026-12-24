// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  useSyncPending: vi.fn(),
}))

vi.mock('../../lib/local-first/sync-status', () => ({
  useSyncPending: mocks.useSyncPending,
}))

import {
  SyncStatusDetail,
  SyncStatusDot,
  SyncStatusLabel,
} from './SyncStatusDot'
import { ObjectCardMeta, colorForTag, priorityColor } from '../objects/ObjectCardMeta'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.useSyncPending.mockReturnValue(false)
})

describe('SyncStatus components', () => {
  it('renders pending state from the hook and explicit overrides', () => {
    mocks.useSyncPending.mockReturnValue(true)
    const { rerender } = render(<SyncStatusDot kind={"notes" as any} id="n1" className="extra" />)
    expect(mocks.useSyncPending).toHaveBeenCalledWith('notes', 'n1')
    const dot = screen.getByRole('status')
    expect(dot).toHaveAttribute('aria-label', 'Syncing changes...')
    expect(dot).toHaveAttribute('title', 'Syncing changes...')
    expect(dot.className).toContain('animate-pulse')
    expect(dot.className).toContain('extra')

    rerender(<SyncStatusDot kind={"notes" as any} id="n1" pending={false} />)
    expect(screen.getByRole('status')).toHaveAttribute('aria-label', 'Synced to cloud')
    expect(screen.getByRole('status').className).toContain('bg-emerald-500')

    rerender(<SyncStatusDot pending={true} />)
    expect(screen.getByRole('status')).toHaveAttribute('aria-label', 'Syncing changes...')
  })

  it('renders label and detail variants', () => {
    mocks.useSyncPending.mockReturnValue(false)
    const { rerender } = render(<SyncStatusLabel className="label-extra" />)
    expect(screen.getByText('Synced to cloud')).toHaveClass('label-extra')

    rerender(<SyncStatusDetail pending={true} />)
    expect(screen.getByText('Syncing changes...')).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveAttribute('aria-label', 'Syncing changes...')
  })
})

describe('ObjectCardMeta', () => {
  it('maps priority and tag colors with fallbacks', () => {
    expect(priorityColor('URGENT')).toBe('var(--ob-tone-red)')
    expect(priorityColor('high')).toBe('var(--ob-tone-amber)')
    expect(priorityColor('medium')).toBe('var(--ob-tone-indigo)')
    expect(priorityColor('low')).toBe('var(--ob-tone-green)')
    expect(priorityColor(null)).toBe('var(--ob-tone-indigo)')
    expect(priorityColor('custom')).toBe('var(--ob-tone-indigo)')

    expect(colorForTag('urgent')).toBe('var(--ob-tone-red)')
    expect(colorForTag('High')).toBe('var(--ob-tone-amber)')
    expect(colorForTag('MEDIUM')).toBe('var(--ob-tone-indigo)')
    expect(colorForTag('low')).toBe('var(--ob-tone-green)')
    expect(colorForTag('design')).toMatch(/^var\(--ob-tone-/)
  })

  it('renders nothing when there is no metadata', () => {
    const { container } = render(<ObjectCardMeta />)
    expect(container.firstChild).toBeNull()

    const empty = render(<ObjectCardMeta tags={[]} priority="   " dueLabel="" />)
    expect(empty.container.firstChild).toBeNull()
  })

  it('renders tags without priority or due metadata', () => {
    render(<ObjectCardMeta tags={['alpha']} />)
    expect(screen.getByTitle('alpha')).toBeInTheDocument()
    expect(screen.queryByText('Tomorrow')).not.toBeInTheDocument()
  })

  it('renders visible tags, priority, extra, and due metadata', () => {
    render(
      <ObjectCardMeta
        tags={['one', 'two', 'three', 'four']}
        priority=" high "
        maxTags={2}
        dueLabel="Tomorrow"
        extra={<span data-testid="extra">extra</span>}
      />,
    )
    expect(screen.getByTitle('one')).toBeInTheDocument()
    expect(screen.getByTitle('two')).toBeInTheDocument()
    expect(screen.queryByTitle('three')).not.toBeInTheDocument()
    expect(screen.getByTitle('high')).toBeInTheDocument()
    expect(screen.getByTestId('extra')).toBeInTheDocument()
    expect(screen.getByText('Tomorrow')).toBeInTheDocument()
  })
})
