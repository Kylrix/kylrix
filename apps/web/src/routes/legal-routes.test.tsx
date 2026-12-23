// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  loaderData: { signedIn: false },
  getCurrentSession: vi.fn(),
  staticPageHead: vi.fn((page: string) => ({ page })),
}))

vi.mock('@tanstack/react-router', () => ({
  createFileRoute: (path: string) => (options: Record<string, unknown>) => ({
    path,
    ...options,
    useLoaderData: () => mocks.loaderData,
  }),
  Link: ({ to, children, ...rest }: { to: string; children: ReactNode; [key: string]: unknown }) => (
    <a href={to} {...rest}>
      {children}
    </a>
  ),
}))

vi.mock('../lib/site-meta', () => ({
  staticPageHead: mocks.staticPageHead,
}))

vi.mock('../server/session', () => ({
  getCurrentSession: mocks.getCurrentSession,
}))

vi.mock('../components/shell/Topbar', () => ({
  Topbar: ({ signedIn }: { signedIn: boolean }) => (
    <div data-testid="topbar" data-signed-in={String(signedIn)} />
  ),
}))

import { Route as RefundRoute, LegalFooter as RefundFooter } from './refund-policy'
import { Route as PrivacyRoute, LegalFooter as PrivacyFooter } from './privacy-policy'
import { Route as TermsRoute, LegalFooter as TermsFooter } from './terms-of-service'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.loaderData = { signedIn: false }
  mocks.getCurrentSession.mockResolvedValue(null)
})

describe.each([
  ['refund-policy', RefundRoute, 'refunds', 'Refund Policy', RefundFooter],
  ['privacy-policy', PrivacyRoute, 'privacy', 'Privacy Policy', PrivacyFooter],
  ['terms-of-service', TermsRoute, 'terms', 'Terms of Service', TermsFooter],
] as const)('%s route', (_name, Route, headKey, heading, Footer) => {
  it('builds head and loads signed-in state with error fallback', async () => {
    expect((Route as any).head()).toEqual({ page: headKey })
    expect(mocks.staticPageHead).toHaveBeenCalledWith(headKey)

    mocks.getCurrentSession.mockResolvedValueOnce({ id: 'u1' })
    await expect((Route as any).loader()).resolves.toEqual({ signedIn: true })

    mocks.getCurrentSession.mockResolvedValueOnce(null)
    await expect((Route as any).loader()).resolves.toEqual({ signedIn: false })

    mocks.getCurrentSession.mockRejectedValueOnce(new Error('down'))
    await expect((Route as any).loader()).resolves.toEqual({ signedIn: false })
  })

  it('renders the page and signed-in topbar state', () => {
    const Page = (Route as any).component as () => ReactNode
    const first = render(<Page />)
    expect(screen.getByTestId('topbar')).toHaveAttribute('data-signed-in', 'false')
    expect(screen.getByRole('heading', { name: heading })).toBeInTheDocument()
    expect(screen.getByRole('navigation', { name: 'Legal' })).toBeInTheDocument()
    first.unmount()

    mocks.loaderData = { signedIn: true }
    render(<Page />)
    expect(screen.getByTestId('topbar')).toHaveAttribute('data-signed-in', 'true')
  })

  it('renders footer links for every current page variant', () => {
    for (const current of ['privacy', 'terms', 'refund'] as const) {
      const view = render(<Footer current={current} />)
      const links = screen.getAllByRole('link').map((link) => link.getAttribute('href'))
      if (current === 'terms') expect(links).not.toContain('/terms-of-service')
      else expect(links).toContain('/terms-of-service')
      if (current === 'privacy') expect(links).not.toContain('/privacy-policy')
      else expect(links).toContain('/privacy-policy')
      if (current === 'refund') expect(links).not.toContain('/refund-policy')
      else expect(links).toContain('/refund-policy')
      expect(links).toContain('/pricing')
      view.unmount()
    }
  })
})
