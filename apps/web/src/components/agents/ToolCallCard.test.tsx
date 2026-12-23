// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { ToolCallList } from './ToolCallCard'

const call = (overrides: Record<string, unknown> = {}) =>
  ({
    id: 'c1',
    name: 'create_idea',
    status: 'success',
    arguments: {},
    durationMs: 250,
    resultPreview: '',
    error: '',
    ...overrides,
  }) as never

describe('ToolCallList', () => {
  it('returns nothing for empty call lists', () => {
    const { container } = render(<ToolCallList calls={[]} />)
    expect(container.firstChild).toBeNull()
  })

  it('renders successful dark cards with summaries and expanded details', () => {
    render(
      <ToolCallList
        compact={true}
        calls={[
          call({
            name: 'create__idea -- now',
            arguments: { title: `  ${'x'.repeat(70)}  ` },
            durationMs: 250,
            resultPreview: 'Created',
          }),
        ]}
      />,
    )
    const toggle = screen.getByRole('button')
    expect(screen.getByText('Create idea now')).toBeInTheDocument()
    expect(screen.getByText(`${'x'.repeat(54)}…`)).toBeInTheDocument()
    expect(screen.getByText('250ms')).toBeInTheDocument()
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByText('Arguments')).not.toBeInTheDocument()

    fireEvent.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText('Arguments')).toBeInTheDocument()
    expect(screen.getByText('Result')).toBeInTheDocument()
    expect(screen.getByText('Created')).toBeInTheDocument()

    fireEvent.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
  })

  it('renders page variant failures with fallback messages and key summaries', () => {
    render(
      <ToolCallList
        variant="page"
        calls={[
          call({
            id: 'c2',
            name: 'delete_goal',
            status: 'error',
            arguments: { goalId: 123, count: 2 },
            durationMs: 1500,
            error: '',
          }),
          call({
            id: 'c3',
            name: 'list_goals',
            status: 'success',
            arguments: {},
            durationMs: -1,
            resultPreview: '',
          }),
          call({
            id: 'c4',
            name: 'long_running',
            status: 'success',
            arguments: { ok: true, text: '   ' },
            durationMs: 1000,
          }),
        ]}
      />,
    )
    const toggles = screen.getAllByRole('button')
    expect(toggles).toHaveLength(3)
    expect(screen.getByText('Delete goal')).toBeInTheDocument()
    expect(screen.getByText('goalId, count')).toBeInTheDocument()
    expect(screen.getByText('1.5s')).toBeInTheDocument()
    fireEvent.click(toggles[0])
    expect(screen.getByText('Error')).toBeInTheDocument()
    expect(screen.getByText('Tool failed')).toBeInTheDocument()
    expect(screen.getByText('Arguments')).toBeInTheDocument()

    expect(screen.getByText('List goals')).toBeInTheDocument()
    expect(screen.getByText('1.0s')).toBeInTheDocument()
    fireEvent.click(toggles[1])
    expect(screen.getByText('Done')).toBeInTheDocument()
    expect(screen.getAllByText('Arguments')).toHaveLength(1)

    fireEvent.click(toggles[2])
    expect(screen.getByText('ok, text')).toBeInTheDocument()
  })

  it('handles empty argument names and non-finite durations', () => {
    render(
      <ToolCallList
        calls={[
          call({
            id: 'c5',
            name: '   ',
            arguments: {},
            durationMs: Number.NaN,
          }),
          call({
            id: 'c6',
            name: 'zero_args',
            arguments: { text: 'short' },
            durationMs: 0,
          }),
        ]}
      />,
    )
    const toggle = screen.getAllByRole('button')[0]
    fireEvent.click(toggle)
    expect(screen.getByText('Result')).toBeInTheDocument()
    expect(screen.getByText('Done')).toBeInTheDocument()
    expect(screen.queryByText('Arguments')).not.toBeInTheDocument()
    expect(screen.getByText('short')).toBeInTheDocument()
  })
})
