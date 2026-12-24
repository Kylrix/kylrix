// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  renderMarkdownHtml: vi.fn(),
  openLogin: vi.fn(),
}))

vi.mock('@tanstack/react-router', () => ({
  createFileRoute: (path: string) => (options: Record<string, unknown>) => ({
    path,
    ...options,
  }),
  Outlet: () => <div data-testid="outlet" />,
}))

vi.mock('../lib/markdown', () => ({
  renderMarkdownHtml: mocks.renderMarkdownHtml,
}))

vi.mock('../components/auth/LoginDrawerProvider', () => ({
  useLoginDrawer: () => ({ open: mocks.openLogin }),
}))

import { EmptyState, PageHeader } from '../components/shell/PageHeader'
import { RoutePending } from '../components/shell/RoutePending'
import { MarkdownContent } from '../components/markdown/MarkdownContent'
import { SignInButton } from '../components/auth/SignInButton'
import { Route as EventsRoute } from './_app.events'
import { Route as FormsRoute } from './_app.forms'
import { Route as GoalsRoute } from './_app.goals'
import { Route as VaultRoute } from './_app.vault'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.renderMarkdownHtml.mockReturnValue('<p>Hello</p>')
})

describe('layout routes', () => {
  it('renders an outlet for each section layout', () => {
    for (const route of [EventsRoute, FormsRoute, GoalsRoute, VaultRoute]) {
      const Component = (route as any).component as () => ReactNode
      render(Component())
      expect(screen.getAllByTestId('outlet').length).toBeGreaterThan(0)
    }
  })
})

describe('RoutePending', () => {
  it('renders loading placeholder cards', () => {
    const { container } = render(<RoutePending />)
    const root = container.firstElementChild
    expect(root).toHaveAttribute('aria-busy', 'true')
    expect(root).toHaveAttribute('aria-live', 'polite')
    expect(container.querySelectorAll('.h-36')).toHaveLength(6)
  })
})

describe('MarkdownContent', () => {
  it('renders sanitized markdown html with optional class names', () => {
    const { container, rerender } = render(<MarkdownContent content="# Hello" />)
    expect(mocks.renderMarkdownHtml).toHaveBeenCalledWith('# Hello')
    const wrapper = container.firstElementChild
    expect(wrapper?.className).toBe('kylrix-markdown')
    expect(wrapper?.textContent).toBe('Hello')

    rerender(<MarkdownContent content="Body" className="extra" />)
    expect(container.firstElementChild?.className).toBe('kylrix-markdown extra')
  })

  it('renders nothing when markdown is empty', () => {
    mocks.renderMarkdownHtml.mockReturnValueOnce('')
    const { container } = render(<MarkdownContent content={null} />)
    expect(container.firstChild).toBeNull()
  })
})

describe('PageHeader and EmptyState', () => {
  it('renders headings, descriptions, and optional actions', () => {
    const { rerender } = render(
      <PageHeader title="Ideas" description="All ideas" action={<button>New</button>} />,
    )
    expect(screen.getByRole('heading', { name: 'Ideas' })).toBeInTheDocument()
    expect(screen.getByText('All ideas')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'New' })).toBeInTheDocument()

    rerender(<PageHeader title="Goals" description="All goals" />)
    expect(screen.queryByRole('button')).not.toBeInTheDocument()

    rerender(
      <EmptyState
        icon={<span>icon</span>}
        title="Nothing here"
        description="Create one"
        action={<button>Create</button>}
      />,
    )
    expect(screen.getByText('Nothing here')).toBeInTheDocument()
    expect(screen.getByText('icon')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Create' })).toBeInTheDocument()

    rerender(<EmptyState icon={<span>icon</span>} title="Empty" description="No action" />)
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })
})

describe('SignInButton', () => {
  it('opens the login drawer with default and custom styling', () => {
    const { rerender } = render(<SignInButton />)
    const defaultButton = screen.getByRole('button', { name: 'Sign in' })
    expect(defaultButton.className).toContain('bg-[var(--ob-primary)]')
    fireEvent.click(defaultButton)
    expect(mocks.openLogin).toHaveBeenCalledTimes(1)

    rerender(<SignInButton label="Join now" className="custom" />)
    const customButton = screen.getByRole('button', { name: 'Join now' })
    expect(customButton.className).toBe('custom')
    fireEvent.click(customButton)
    expect(mocks.openLogin).toHaveBeenCalledTimes(2)
  })
})
