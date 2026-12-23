// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  useNativeSidebar: vi.fn(() => ({ width: 333, push: mocks.push })),
}))

vi.mock('@tanstack/react-router', () => ({
  Link: ({ to, children, ...rest }: { to: string; children: ReactNode }) => (
    <a href={to} {...rest}>
      {children}
    </a>
  ),
}))

vi.mock('../sidebar/NativeSidebar', () => ({
  useNativeSidebar: mocks.useNativeSidebar,
}))

vi.mock('./ShareSidebar', () => ({
  ShareSidebar: (props: { api: unknown; options: { resourceId: string } }) => (
    <div data-testid="share-sidebar" data-resource={props.options.resourceId} />
  ),
}))

vi.mock('../brand/Logo', () => ({
  LogoMark: ({ size }: { size?: number }) => <span data-testid="logo-mark">{size}</span>,
}))

vi.mock('../auth/SignInButton', () => ({
  SignInButton: ({ className }: { className?: string }) => (
    <button className={className}>sign-in-button</button>
  ),
}))

import {
  ShareSidebarProvider,
  useShareSidebar,
} from './ShareSidebarProvider'
import { CopyPublicLinkButton } from './CopyPublicLinkButton'
import { ShareStatusButton } from './ShareStatusButton'
import { SharedPageShell, SharedUnavailable } from './SharedPageShell'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.useNativeSidebar.mockReturnValue({ width: 333, push: mocks.push })
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

function ShareConsumer({ options }: { options?: Parameters<ReturnType<typeof useShareSidebar>['openShare']>[0] }) {
  const { openShare } = useShareSidebar()
  return (
    <button onClick={() => openShare(options!)}>
      open-share
    </button>
  )
}

describe('ShareSidebarProvider', () => {
  it('pushes a share sidebar panel with normalized resource slugs', () => {
    render(
      <ShareSidebarProvider>
        <ShareConsumer
          options={{
            resourceType: ' Note Type ',
            resourceId: 'res-1',
            title: 'Shared title',
          } as never}
        />
      </ShareSidebarProvider>,
    )
    fireEvent.click(screen.getByRole('button', { name: 'open-share' }))
    expect(mocks.push).toHaveBeenCalledTimes(1)
    const config = mocks.push.mock.calls[0][0]
    expect(config).toMatchObject({
      key: 'share-note-type-res-1',
      width: 440,
      presentation: 'bottom',
      mobileHeight: 62,
      title: 'Shared title',
    })
    const element = config.render({ api: true })
    render(element)
    expect(screen.getByTestId('share-sidebar')).toHaveAttribute('data-resource', 'res-1')
  })

  it('throws when the context hook is used outside the provider', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    try {
      expect(() => render(<ShareConsumer />)).toThrow(
        'useShareSidebar must be used inside ShareSidebarProvider',
      )
    } finally {
      error.mockRestore()
    }
  })
})

describe('CopyPublicLinkButton', () => {
  it('copies the absolute URL and resets the copied state after a timeout', async () => {
    vi.useFakeTimers()
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    })
    const { getByRole, rerender } = render(<CopyPublicLinkButton path="/p/one" />)
    const button = getByRole('button', { name: 'Copy public link' })
    expect(button).toHaveAttribute('title', 'Copy public link')
    expect(button.textContent).toContain('Copy link')

    await act(async () => {
      fireEvent.click(button)
    })
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/p/one`)
    expect(button).toHaveAttribute('title', 'Link copied')
    expect(button.textContent).toContain('Copied')

    await act(async () => {
      fireEvent.click(button)
    })
    act(() => {
      vi.advanceTimersByTime(1600)
    })
    expect(button).toHaveAttribute('title', 'Copy public link')

    rerender(<CopyPublicLinkButton path="/p/two" className="custom-link" />)
    expect(button.className).toBe('custom-link')
  })

  it('ignores clipboard failures and clears timers on unmount', async () => {
    vi.useFakeTimers()
    const clearTimeout = vi.spyOn(window, 'clearTimeout')
    const writeText = vi.fn().mockRejectedValue(new Error('denied'))
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    })
    const first = render(<CopyPublicLinkButton path="/p/one" />)
    await act(async () => {
      fireEvent.click(first.getByRole('button'))
    })
    expect(first.getByRole('button')).toHaveAttribute('title', 'Copy public link')
    first.unmount()

    writeText.mockResolvedValueOnce(undefined)
    const second = render(<CopyPublicLinkButton path="/p/two" />)
    await act(async () => {
      fireEvent.click(second.getByRole('button'))
    })
    second.unmount()
    expect(clearTimeout).toHaveBeenCalled()
  })
})

describe('ShareStatusButton', () => {
  it('renders tip states and calls handlers with propagation stopped', () => {
    const onClick = vi.fn()
    const parentClick = vi.fn()
    const { getByRole, rerender } = render(
      <div onClick={parentClick}>
        <ShareStatusButton isPublic={false} label="Share item" onClick={onClick} />
      </div>,
    )
    let button = getByRole('button', { name: 'Share item' })
    expect(button).toHaveAttribute('title', 'Share')
    expect(button.style.color).toContain('rgba')
    fireEvent.click(button)
    expect(onClick).toHaveBeenCalledTimes(1)
    expect(parentClick).not.toHaveBeenCalled()

    rerender(
      <ShareStatusButton isPublic={true} accentColor="#10B981" label="Share item" onClick={onClick} />,
    )
    button = getByRole('button', { name: 'Share item' })
    expect(button).toHaveAttribute('title', 'Manage sharing')
    expect(button.style.color).toContain('var(--ob-tone-emerald)')

    rerender(
      <ShareStatusButton
        isPublic={false}
        copied={true}
        accentColor="#123456"
        label="Share item"
        onClick={onClick}
      />,
    )
    button = getByRole('button', { name: 'Share item' })
    expect(button).toHaveAttribute('title', 'Link copied')
    expect(button.style.color).toContain('rgb(18, 52, 86)')

    rerender(
      <ShareStatusButton isPublic={false} busy={true} copied={true} label="Share item" onClick={onClick} />,
    )
    expect(getByRole('button', { name: 'Share item' })).toHaveAttribute(
      'title',
      'Confirming share…',
    )
    expect(getByRole('button', { name: 'Share item' })).toBeDisabled()
  })
})

describe('SharedPageShell', () => {
  it('renders signed-in and signed-out shell states', () => {
    const { container, rerender } = render(
      <SharedPageShell signedIn={true}>
        <span>shared content</span>
      </SharedPageShell>,
    )
    expect(screen.getByText('shared content')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Open workspace' })).toHaveAttribute('href', '/app')
    expect(screen.getByTestId('logo-mark')).toHaveTextContent('32')
    const wrapper = container.querySelector('[style]') as HTMLElement
    expect(wrapper.style.getPropertyValue('--rail-w')).toBe('333px')

    rerender(
      <SharedPageShell signedIn={false}>
        <span>shared content</span>
      </SharedPageShell>,
    )
    expect(screen.getByRole('button', { name: 'sign-in-button' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Open workspace' })).not.toBeInTheDocument()
  })

  it('renders unavailable states with a home link', () => {
    render(
      <SharedUnavailable
        title="Missing"
        description="Gone"
        icon={<span data-testid="icon">!</span>}
      />,
    )
    expect(screen.getByRole('heading', { name: 'Missing' })).toBeInTheDocument()
    expect(screen.getByText('Gone')).toBeInTheDocument()
    expect(screen.getByTestId('icon')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Open Kylrix' })).toHaveAttribute('href', '/')
  })
})
