// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'

const mocks = vi.hoisted(() => ({
  loginOpen: false,
  ensureAccountTransitionPurge: vi.fn(),
  configuredRealtimeHost: vi.fn(() => 'wss://realtime.example'),
  siteOrigin: vi.fn(() => 'https://kylrix.tech'),
  siteMetaImagePath: vi.fn(() => '/og.png'),
}))

vi.mock('@tanstack/react-router', () => ({
  createRootRoute: (config: Record<string, unknown>) => config,
  HeadContent: () => <meta data-testid="head-content" />,
  Scripts: () => <script data-testid="scripts" />,
  Link: ({ to, children, ...rest }: { to: string; children: ReactNode; [key: string]: unknown }) => (
    <a href={to} {...rest}>
      {children}
    </a>
  ),
}))

vi.mock('@tanstack/react-router-devtools', () => ({
  TanStackRouterDevtoolsPanel: () => <div data-testid="router-devtools" />,
}))

vi.mock('@tanstack/react-devtools', () => ({
  TanStackDevtools: ({
    config,
    plugins,
  }: {
    config: Record<string, unknown>
    plugins: Array<{ name: string; render: ReactNode }>
  }) => (
    <div
      data-testid="devtools"
      data-position={String(config.position)}
      data-plugins={plugins.map((plugin) => plugin.name).join(',')}
    >
      {plugins[0]?.render}
    </div>
  ),
}))

vi.mock('../styles.css?url', () => ({ default: '/styles.css' }))

vi.mock('../components/auth/LoginDrawer', () => ({
  LoginDrawer: () => <div data-testid="login-drawer" />,
}))

vi.mock('../components/auth/LoginDrawerProvider', () => ({
  LoginDrawerProvider: ({ children }: { children: ReactNode }) => <>{children}</>,
  useLoginDrawer: () => ({ isOpen: mocks.loginOpen }),
}))

vi.mock('../components/sidebar/NativeSidebar', () => ({
  NativeSidebarHost: () => <div data-testid="native-sidebar-host" />,
  NativeSidebarProvider: ({ children }: { children: ReactNode }) => <>{children}</>,
}))

vi.mock('../components/context-menu/ContextMenuProvider', () => ({
  ContextMenuProvider: ({ children }: { children: ReactNode }) => <>{children}</>,
}))

vi.mock('../components/sidebar/ObjectSidebarProvider', () => ({
  ObjectSidebarProvider: ({ children }: { children: ReactNode }) => <>{children}</>,
}))

vi.mock('../components/share/ShareSidebarProvider', () => ({
  ShareSidebarProvider: ({ children }: { children: ReactNode }) => <>{children}</>,
}))

vi.mock('../components/vault/VaultSession', () => ({
  VaultSessionProvider: ({ children }: { children: ReactNode }) => <>{children}</>,
}))

vi.mock('../lib/offline/store', () => ({
  ensureAccountTransitionPurge: mocks.ensureAccountTransitionPurge,
}))

vi.mock('../lib/site-meta', () => ({
  siteOrigin: mocks.siteOrigin,
  siteMetaImagePath: mocks.siteMetaImagePath,
}))

vi.mock('../lib/deployment-mode', () => ({
  configuredRealtimeHost: mocks.configuredRealtimeHost,
}))

import { Route } from './__root'

beforeEach(() => {
  vi.resetAllMocks()
  mocks.loginOpen = false
  mocks.configuredRealtimeHost.mockReturnValue('wss://realtime.example')
  mocks.siteOrigin.mockReturnValue('https://kylrix.tech')
  mocks.siteMetaImagePath.mockReturnValue('/og.png')
  mocks.ensureAccountTransitionPurge.mockResolvedValue(undefined)
})

describe('root route head and error pages', () => {
  it('builds document meta and links with configured realtime host', () => {
    const head = ((Route as any).head as () => Record<string, unknown>)()
    const meta = head.meta as Array<Record<string, string>>
    expect(meta).toContainEqual({ charSet: 'utf-8' })
    expect(meta).toContainEqual({
      name: 'kylrix-realtime-host',
      content: 'wss://realtime.example',
    })
    expect(meta).toContainEqual({ property: 'og:url', content: 'https://kylrix.tech/' })
    expect(meta).toContainEqual({ property: 'og:image', content: '/og.png' })
    expect(meta).toContainEqual({ name: 'twitter:image', content: '/og.png' })
    const links = head.links as Array<Record<string, string>>
    expect(links).toContainEqual({ rel: 'stylesheet', href: '/styles.css' })
    expect(links).toContainEqual({ rel: 'icon', href: '/favicon.ico', sizes: '16x16 32x32' })
  })

  it('falls back to none when no realtime host is configured', () => {
    mocks.configuredRealtimeHost.mockReturnValue(null as any)
    const head = ((Route as any).head as () => Record<string, unknown>)()
    const meta = head.meta as Array<Record<string, string>>
    expect(meta).toContainEqual({ name: 'kylrix-realtime-host', content: 'none' })
  })

  it('renders the not found page', () => {
    const NotFound = (Route as any).notFoundComponent as () => ReactNode
    render(<NotFound />)
    expect(screen.getByText('404')).toBeInTheDocument()
    expect(screen.getByText('That page does not exist or has moved.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to Kylrix' })).toHaveAttribute('href', '/')
  })

  it('renders error messages and reset actions', () => {
    const ErrorPage = (Route as any).errorComponent as (props: {
      error: unknown
      reset: () => void
    }) => ReactNode
    const reset = vi.fn()
    const { rerender } = render(<ErrorPage error={new Error('Boom')} reset={reset} />)
    expect(screen.getByText('Boom')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(reset).toHaveBeenCalledTimes(1)

    rerender(<ErrorPage error={new Error('')} reset={reset} />)
    expect(
      screen.getByText('An unexpected error occurred. Please try again.'),
    ).toBeInTheDocument()

    rerender(<ErrorPage error="raw failure" reset={reset} />)
    expect(
      screen.getByText('An unexpected error occurred. Please try again.'),
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to Kylrix' })).toHaveAttribute('href', '/')
  })
})

describe('root document shell', () => {
  it('renders providers, theme bootstrap, layout margin, devtools, and purge effect', () => {
    const Shell = (Route as any).shellComponent as (props: { children: ReactNode }) => ReactNode
    const { container, rerender } = render(
      <Shell>
        <main>Page content</main>
      </Shell>,
    )
    expect(mocks.ensureAccountTransitionPurge).toHaveBeenCalledTimes(1)
    expect(screen.getByText('Page content')).toBeInTheDocument()
    expect(screen.getByTestId('native-sidebar-host')).toBeInTheDocument()
    expect(screen.getByTestId('login-drawer')).toBeInTheDocument()
    expect(document.querySelector('[data-testid="head-content"]')).not.toBeNull()
    expect(document.querySelector('[data-testid="scripts"]')).not.toBeNull()
    expect(screen.getByTestId('router-devtools')).toBeInTheDocument()
    expect(screen.getByTestId('devtools')).toHaveAttribute('data-position', 'bottom-right')
    expect(screen.getByTestId('devtools')).toHaveAttribute('data-plugins', 'Tanstack Router')
    expect(document.head.innerHTML).toContain('kylrix_theme_pref')
    expect(container.innerHTML).toContain('md:mr-0')

    mocks.loginOpen = true
    rerender(
      <Shell>
        <main>Page content</main>
      </Shell>,
    )
    expect(container.innerHTML).toContain('md:mr-[480px]')
  })
})
