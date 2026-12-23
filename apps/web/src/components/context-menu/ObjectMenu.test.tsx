// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { render } from '@testing-library/react'

import { buildObjectMenuItems } from './ObjectMenu'

describe('buildObjectMenuItems', () => {
  it('returns no items without callbacks', () => {
    expect(buildObjectMenuItems({ kind: 'idea', title: 'Idea' })).toEqual([])
  })

  it('builds all supported entries and labels for each toggle state', () => {
    const onOpen = vi.fn()
    const onCopyText = vi.fn()
    const onCollaboratorKeys = vi.fn()
    const onPruneEnv = vi.fn()
    const onTogglePin = vi.fn()
    const onToggleStatus = vi.fn()
    const onToggleShare = vi.fn()
    const onDelete = vi.fn()
    const items = buildObjectMenuItems({
      kind: 'vault',
      title: 'Secret',
      isPublic: true,
      isPinned: true,
      onOpen,
      onCopyText,
      onCollaboratorKeys,
      onPruneEnv,
      extra: [{ label: 'Extra item' }],
      moveItems: [{ label: 'Move item' }],
      onTogglePin,
      onToggleStatus,
      statusLabel: 'Mark done',
      onToggleShare,
      onDelete,
    })
    expect(items.map((entry) => entry.label)).toEqual([
      'Open Vault item',
      'Copy Content',
      'Scoped keys',
      'Prune variables',
      'Extra item',
      'Move item',
      'Unpin',
      'Mark done',
      'Manage sharing',
      'Move vault item to trash',
    ])
    const icons = items.filter((entry) => entry.icon)
    expect(icons.length).toBeGreaterThan(0)
    for (const entry of icons) {
      const wrapper = render(<>{entry.icon}</>)
      expect(wrapper.container.querySelector('svg')).toBeInTheDocument()
    }
    expect(items.at(-1)?.variant).toBe('destructive')
    expect(items[0]?.onClick).toBe(onOpen)
  })

  it('uses alternate copy, pin, share, and kind labels', () => {
    const items = buildObjectMenuItems({
      kind: 'totp',
      title: 'Code',
      isPinned: false,
      isPublic: false,
      onCopyText: vi.fn(),
      onTogglePin: vi.fn(),
      onToggleStatus: vi.fn(),
      onToggleShare: vi.fn(),
      onDelete: vi.fn(),
    })
    expect(items.map((entry) => entry.label)).toEqual([
      'Copy Code',
      'Pin to top',
      'Share',
      'Move smart code to trash',
    ])

    for (const [kind, label] of [
      ['idea', 'Idea'],
      ['goal', 'Goal'],
      ['event', 'Event'],
      ['form', 'Form'],
      ['flow', 'Flow'],
      ['agent', 'Session'],
    ] as const) {
      const [open] = buildObjectMenuItems({ kind, title: 'x', onOpen: vi.fn() })
      expect(open.label).toBe(`Open ${label}`)
    }
  })
})
