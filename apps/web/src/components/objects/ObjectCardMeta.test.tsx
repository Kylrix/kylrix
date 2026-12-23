// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { ObjectCardMeta, colorForTag, priorityColor } from './ObjectCardMeta'

describe('ObjectCardMeta utilities', () => {
  it('resolves priority colors with defaults and fallbacks', () => {
    expect(priorityColor(undefined)).toBe('var(--ob-tone-indigo)')
    expect(priorityColor(null)).toBe('var(--ob-tone-indigo)')
    expect(priorityColor('HIGH')).toBe('var(--ob-tone-amber)')
    expect(priorityColor('urgent')).toBe('var(--ob-tone-red)')
    expect(priorityColor('low')).toBe('var(--ob-tone-green)')
    expect(priorityColor('medium')).toBe('var(--ob-tone-indigo)')
    expect(priorityColor('unknown')).toBe('var(--ob-tone-indigo)')
  })

  it('uses priority colors for matching tags and hashes other tags', () => {
    expect(colorForTag('urgent')).toBe('var(--ob-tone-red)')
    expect(colorForTag('HIGH')).toBe('var(--ob-tone-amber)')
    expect(colorForTag('medium')).toBe('var(--ob-tone-indigo)')
    expect(colorForTag('Low')).toBe('var(--ob-tone-green)')
    expect(colorForTag('alpha')).toMatch(/^var\(--ob-tone-/)
    expect(colorForTag('')).toMatch(/^var\(--ob-tone-/)
  })
})

describe('ObjectCardMeta', () => {
  it('renders nothing when no metadata is present', () => {
    const { container } = render(<ObjectCardMeta />)
    expect(container.firstChild).toBeNull()
    const whitespace = render(<ObjectCardMeta priority="   " />)
    expect(whitespace.container.firstChild).toBeNull()
  })

  it('renders tags, priority, extra content, and due labels', () => {
    const { rerender } = render(
      <ObjectCardMeta tags={['one', 'two', 'three', 'four']} maxTags={2} />,
    )
    expect(screen.getByText('one')).toBeInTheDocument()
    expect(screen.getByText('two')).toBeInTheDocument()
    expect(screen.queryByText('three')).not.toBeInTheDocument()

    rerender(
      <ObjectCardMeta
        priority=" high "
        dueLabel="Due tomorrow"
        extra={<span data-testid="extra">extra</span>}
      />,
    )
    expect(screen.getByText('high')).toBeInTheDocument()
    expect(screen.getByText('Due tomorrow')).toBeInTheDocument()
    expect(screen.getByTestId('extra')).toBeInTheDocument()

    rerender(<ObjectCardMeta dueLabel="Today" />)
    expect(screen.getByText('Today')).toBeInTheDocument()

    rerender(<ObjectCardMeta extra={<span>extra only</span>} />)
    expect(screen.getByText('extra only')).toBeInTheDocument()
  })
})
