// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'

const mocks = vi.hoisted(() => ({
  useSidebarPanel: vi.fn(),
  frameProps: null as null | {
    title: string
    subtitle?: string
    accent?: string
    onClose: () => void
    children?: ReactNode
  },
}))

vi.mock('../sidebar/NativeSidebar', () => ({
  useSidebarPanel: mocks.useSidebarPanel,
}))

vi.mock('../sidebar/SidebarChrome', () => ({
  SidebarFrame: (props: NonNullable<typeof mocks.frameProps>) => {
    mocks.frameProps = props
    return (
      <div>
        <h2>{props.title}</h2>
        <p>{props.subtitle}</p>
        <button onClick={props.onClose}>frame-close</button>
        {props.children}
      </div>
    )
  },
  sidebarAccentStyle: (accent: string) => ({ color: accent }),
}))

import { NulrixComingSoonPanel } from './NulrixComingSoonPanel'

describe('NulrixComingSoonPanel', () => {
  it('registers the inbox panel and closes through both paths', () => {
    const onClose = vi.fn()
    mocks.useSidebarPanel.mockClear()
    mocks.frameProps = null
    const { container } = render(
      <NulrixComingSoonPanel open={true} onClose={onClose} feature="inbox" />,
    )
    expect(container.firstChild).toBeNull()
    expect(mocks.useSidebarPanel).toHaveBeenCalledTimes(1)
    const [open, config] = mocks.useSidebarPanel.mock.calls[0]
    expect(open).toBe(true)
    expect(config).toMatchObject({
      key: 'nulrix-inbox',
      width: 420,
      presentation: 'bottom',
      mobileHeight: 56,
      onClose,
    })

    const api = { close: vi.fn() }
    const element = config.render(api)
    render(element)
    expect(screen.getByRole('heading', { name: 'Inbox' })).toBeInTheDocument()
    expect(screen.getByText('Talk to people and their agents')).toBeInTheDocument()
    expect((mocks.frameProps as any)?.accent).toBe('#6366F1')

    mocks.frameProps!.onClose()
    expect(api.close).toHaveBeenCalledTimes(1)
    expect(onClose).toHaveBeenCalledTimes(1)

    // Render the wallet feature separately.
    render(<NulrixComingSoonPanel open={false} onClose={onClose} feature="wallet" />)
    const walletConfig = mocks.useSidebarPanel.mock.calls.at(-1)![1]
    render(walletConfig.render(api))
    expect(screen.getByRole('heading', { name: 'Wallet' })).toBeInTheDocument()
    expect(screen.getByText('Get your agents paid')).toBeInTheDocument()
    expect((mocks.frameProps as any)?.accent).toBe('#10B981')
  })

  it('closes and notifies when the content closes itself', () => {
    const onClose = vi.fn()
    mocks.useSidebarPanel.mockClear()
    render(<NulrixComingSoonPanel open={true} onClose={onClose} feature="wallet" />)
    const config = mocks.useSidebarPanel.mock.calls[0][1]
    const api = { close: vi.fn() }
    render(config.render(api))
    fireEvent.click(screen.getByRole('button', { name: 'frame-close' }))
    expect(api.close).toHaveBeenCalled()
    expect(onClose).toHaveBeenCalled()
  })
})
