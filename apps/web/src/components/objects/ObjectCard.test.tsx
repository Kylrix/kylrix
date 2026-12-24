// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  consumeClick: vi.fn<() => boolean>(),
  onPointerDown: vi.fn(),
}))

vi.mock('../context-menu/useLongPress', () => ({
  useLongPress: () => ({
    longPressHandlers: { onPointerDown: mocks.onPointerDown },
    consumeClick: mocks.consumeClick,
  }),
}))

vi.mock('../common/SyncStatusDot', () => ({
  SyncStatusDot: (p: { kind: string; id: string }) => (
    <span data-testid="sync">
      {p.kind}:{p.id}
    </span>
  ),
}))

import { ObjectCard } from './ObjectCard'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.consumeClick.mockReturnValue(false)
})

describe('ObjectCard', () => {
  it('renders idea cards with interactive details and keyboard activation', () => {
    const onClick = vi.fn()
    const onContextMenu = vi.fn()
    const onLongPress = vi.fn()
    render(
      <ObjectCard
        variant="idea"
        uniform={true}
        selected={true}
        onClick={onClick}
        onContextMenu={onContextMenu}
        onLongPress={onLongPress}
        leading={<span data-testid="leading">L</span>}
        title="An idea"
        titleClassName="custom-title"
        syncKind={"notes" as any}
        syncId="n1"
        subtitle="A subtitle"
        trailing={<span data-testid="trailing">T</span>}
        footer={<span data-testid="footer">F</span>}
        dataSearchHit="hit"
      />,
    )
    const card = screen.getByRole('button')
    expect(card).toHaveAttribute('data-search-hit', 'hit')
    expect(card.className).toContain('rounded-[26px]')
    expect(card.className).toContain('border-[#10B981]')
    expect(card.className).toContain('min-h-[152px]')
    expect(card.querySelector('.custom-title')).toHaveTextContent('An idea')
    expect(screen.getByTestId('sync')).toHaveTextContent('notes:n1')
    expect(screen.getByText('A subtitle').className).toContain('line-clamp-2')

    fireEvent.click(card)
    expect(onClick).toHaveBeenCalledTimes(1)
    fireEvent.contextMenu(card)
    expect(onContextMenu).toHaveBeenCalledTimes(1)

    fireEvent.keyDown(card, { key: 'Enter' })
    expect(onClick).toHaveBeenCalledTimes(2)
    fireEvent.keyDown(card, { key: ' ' })
    expect(onClick).toHaveBeenCalledTimes(3)
    fireEvent.keyDown(card, { key: 'Tab' })
    expect(onClick).toHaveBeenCalledTimes(3)
    fireEvent.keyDown(screen.getByText('A subtitle'), { key: 'Enter' })
    expect(onClick).toHaveBeenCalledTimes(3)

    // Child containers stop propagation.
    fireEvent.click(screen.getByTestId('leading'))
    fireEvent.click(screen.getByTestId('trailing'))
    fireEvent.click(screen.getByTestId('footer'))
    expect(onClick).toHaveBeenCalledTimes(3)

    mocks.consumeClick.mockReturnValueOnce(true)
    fireEvent.click(card)
    expect(onClick).toHaveBeenCalledTimes(3)
  })

  it('renders task cards with rail color, node subtitle, and no onClick', () => {
    render(
      <ObjectCard
        variant="task"
        uniform={true}
        selected={false}
        railColor="#ff0000"
        title={<span>Task title</span>}
        subtitle={<span data-testid="node-subtitle">Node subtitle</span>}
        footer={<span>Task footer</span>}
      />,
    )
    const card = screen.getByText('Task title').closest('.rounded-2xl') as HTMLElement
    expect(card).not.toHaveAttribute('role')
    expect(card).not.toHaveAttribute('tabindex')
    expect(card.className).toContain('rounded-2xl')
    expect(card.className).toContain('min-h-[112px]')
    expect(card.querySelector('[style*="background-color"]')).toBeTruthy()
    expect(screen.getByTestId('node-subtitle')).toBeInTheDocument()
    expect(card.querySelector('.line-clamp-2')).toBeTruthy()

    fireEvent.keyDown(card, { key: 'Enter' })
  })

  it('renders selected non-uniform task cards with leading and footer', () => {
    render(
      <ObjectCard
        variant="task"
        uniform={false}
        selected={true}
        railColor="#00ff00"
        leading={<span>Lead</span>}
        title="Selected task"
        footer={<span>Foot</span>}
      />,
    )
    const card = screen.getByText('Selected task').closest('.ob-depth-card') as HTMLElement
    expect(card.className).toContain('border-[#10B981]')
    expect(card.className).not.toContain('min-h-[112px]')
    const footer = screen.getByText('Foot').closest('div')
    expect(footer?.className).toContain('pl-9')
    expect(card.querySelector('[style*="background-color"]')).toBeTruthy()
  })

  it('renders minimal cards without optional sections', () => {
    const { rerender } = render(<ObjectCard variant="idea" title="Bare" subtitle="Only subtitle" />)
    let card = screen.getByText('Bare').closest('.ob-depth-card') as HTMLElement
    expect(card.className).not.toContain('border-[#10B981]')
    expect(card.className).not.toContain('min-h-[152px]')
    expect(screen.queryByTestId('sync')).not.toBeInTheDocument()
    expect(card.querySelector('.line-clamp-3')).toBeInTheDocument()

    rerender(<ObjectCard variant="idea" title="Bare" subtitle={undefined} />)
    card = screen.getByText('Bare').closest('.ob-depth-card') as HTMLElement
    expect(screen.queryByText('Only subtitle')).not.toBeInTheDocument()
    expect(card.querySelector('.line-clamp-3')).toBeNull()
  })
})
