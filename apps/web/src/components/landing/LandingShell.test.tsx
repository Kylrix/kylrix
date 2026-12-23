// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'

const mocks = vi.hoisted(() => ({
  openSidebar: vi.fn(),
  closeSidebar: vi.fn(),
  openLogin: vi.fn(),
  navigate: vi.fn(),
  heroProps: null as null | { onGetStarted: () => void; mcpUri: string },
  pricingProps: null as null | { onSelectPlan: (plan: 'free' | 'pro' | 'teams') => void },
  topbarProps: null as null | { signedIn: boolean; avatar?: ReactNode },
  getStartedProps: null as null | {
    initialPlan: string
    mcpUri: string
    onClose: () => void
    onContinue: (plan: 'free' | 'pro' | 'teams') => void
  },
}))

vi.mock('@tanstack/react-router', () => ({
  useNavigate: () => mocks.navigate,
}))

vi.mock('./ArchitectureShowcase', () => ({
  ArchitectureShowcase: () => <div data-testid="architecture" />,
}))
vi.mock('./GetStartedSidebar', () => ({
  GetStartedSidebar: (props: NonNullable<typeof mocks.getStartedProps>) => {
    mocks.getStartedProps = props
    return (
      <div data-testid="get-started">
        <button onClick={props.onClose}>get-started-close</button>
        <button onClick={() => props.onContinue('free')}>continue-free</button>
        <button onClick={() => props.onContinue('pro')}>continue-pro</button>
      </div>
    )
  },
}))
vi.mock('./HeroSection', () => ({
  HeroSection: (props: NonNullable<typeof mocks.heroProps>) => {
    mocks.heroProps = props
    return <button onClick={props.onGetStarted}>hero-start</button>
  },
}))
vi.mock('./PricingSection', () => ({
  PricingSection: (props: NonNullable<typeof mocks.pricingProps>) => {
    mocks.pricingProps = props
    return (
      <div>
        <button onClick={() => props.onSelectPlan('free')}>select-free</button>
        <button onClick={() => props.onSelectPlan('pro')}>select-pro</button>
        <button onClick={() => props.onSelectPlan('teams')}>select-teams</button>
      </div>
    )
  },
}))
vi.mock('./WorkflowExplorer', () => ({
  WorkflowExplorer: ({ mcpUri }: { mcpUri: string }) => (
    <div data-testid="workflow">{mcpUri}</div>
  ),
}))
vi.mock('./LandingFooter', () => ({
  LandingFooter: ({ onGetStarted }: { onGetStarted: () => void }) => (
    <button onClick={onGetStarted}>footer-start</button>
  ),
}))
vi.mock('../shell/Topbar', () => ({
  Topbar: (props: NonNullable<typeof mocks.topbarProps>) => {
    mocks.topbarProps = props
    return (
      <div data-testid="topbar" data-signed-in={String(props.signedIn)}>
        {props.avatar}
      </div>
    )
  },
}))
vi.mock('../common/IdentityAvatar', () => ({
  IdentityAvatar: (props: Record<string, unknown>) => (
    <div data-testid="identity-avatar" data-size={String(props.size)}>
      {String(props.fallback)}
    </div>
  ),
}))
vi.mock('../auth/LoginDrawerProvider', () => ({
  useLoginDrawer: () => ({ open: mocks.openLogin }),
}))
vi.mock('../sidebar/NativeSidebar', () => ({
  useNativeSidebar: () => ({
    open: mocks.openSidebar,
    close: mocks.closeSidebar,
    width: 360,
  }),
}))

import { LandingShell } from './LandingShell'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.heroProps = null
  mocks.pricingProps = null
  mocks.topbarProps = null
  mocks.getStartedProps = null
})

describe('LandingShell', () => {
  it('renders signed-out landing shell and opens get-started sidebar', () => {
    const { container, unmount } = render(<LandingShell user={null} mcpUri="https://mcp.test" />)
    expect(mocks.heroProps?.mcpUri).toBe('https://mcp.test')
    expect(screen.getByTestId('workflow')).toHaveTextContent('https://mcp.test')
    expect(screen.getByTestId('topbar')).toHaveAttribute('data-signed-in', 'false')
    expect(screen.queryByTestId('identity-avatar')).not.toBeInTheDocument()
    expect((container.firstChild as HTMLElement).style.getPropertyValue('--landing-rail-w')).toBe(
      '360px',
    )

    fireEvent.click(screen.getByText('hero-start'))
    expect(mocks.openSidebar).toHaveBeenCalledTimes(1)
    const config = mocks.openSidebar.mock.calls[0][0]
    expect(config).toMatchObject({
      key: 'landing-get-started',
      width: 480,
      presentation: 'bottom',
      mobileHeight: 76,
    })
    const api = { close: vi.fn() }
    render(config.render(api))
    expect(mocks.getStartedProps).toMatchObject({
      initialPlan: 'free',
      mcpUri: 'https://mcp.test',
    })

    fireEvent.click(screen.getByText('get-started-close'))
    expect(api.close).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByText('continue-free'))
    expect(api.close).toHaveBeenCalledTimes(2)
    expect(mocks.openLogin).toHaveBeenCalledTimes(1)
    expect(mocks.navigate).not.toHaveBeenCalled()

    unmount()
    expect(mocks.closeSidebar).toHaveBeenCalledWith('landing-get-started')
  })

  it('navigates signed-in users according to plan', () => {
    render(
      <LandingShell
        user={{
          id: 'u1',
          name: 'Ada Lovelace',
          email: 'ada@example.com',
          username: 'ada',
          image: null,
        } as never}
        mcpUri="https://mcp.test"
      />,
    )
    expect(screen.getByTestId('topbar')).toHaveAttribute('data-signed-in', 'true')
    expect(screen.getByTestId('identity-avatar')).toHaveTextContent('A')
    expect(screen.getByTestId('identity-avatar')).toHaveAttribute('data-size', '38')

    fireEvent.click(screen.getByText('select-free'))
    expect(mocks.navigate).toHaveBeenLastCalledWith({ to: '/app' })
    fireEvent.click(screen.getByText('select-pro'))
    expect(mocks.navigate).toHaveBeenLastCalledWith({ to: '/pricing' })
    fireEvent.click(screen.getByText('select-teams'))
    expect(mocks.navigate).toHaveBeenLastCalledWith({ to: '/pricing' })
    fireEvent.click(screen.getByText('footer-start'))
    expect(mocks.navigate).toHaveBeenLastCalledWith({ to: '/app' })
    expect(mocks.openSidebar).not.toHaveBeenCalled()
  })

  it('falls back to U initials for missing signed-in profile fields', () => {
    render(
      <LandingShell
        user={{ id: 'u1', name: '', email: '', username: '', image: null } as never}
        mcpUri="mcp://x"
      />,
    )
    expect(screen.getByTestId('identity-avatar')).toHaveTextContent('U')
  })
})
