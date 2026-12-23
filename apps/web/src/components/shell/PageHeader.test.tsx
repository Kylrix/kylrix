// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { EmptyState, PageHeader } from './PageHeader'

describe('PageHeader and EmptyState', () => {
  it('renders page headers with and without actions', () => {
    const { rerender } = render(
      <PageHeader title="Ideas" description="All ideas" action={<button>New</button>} />,
    )
    expect(screen.getByRole('heading', { name: 'Ideas' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'New' })).toBeInTheDocument()
    rerender(<PageHeader title="Goals" description="All goals" />)
    expect(screen.getByRole('heading', { name: 'Goals' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'New' })).not.toBeInTheDocument()
  })

  it('renders empty states with and without actions', () => {
    const { rerender } = render(
      <EmptyState
        icon={<span data-testid="icon">i</span>}
        title="Nothing here"
        description="Create one"
        action={<button>Create</button>}
      />,
    )
    expect(screen.getByTestId('icon')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Nothing here' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Create' })).toBeInTheDocument()
    rerender(
      <EmptyState
        icon={<span data-testid="icon">i</span>}
        title="Empty"
        description="No action"
      />,
    )
    expect(screen.queryByRole('button', { name: 'Create' })).not.toBeInTheDocument()
  })
})
