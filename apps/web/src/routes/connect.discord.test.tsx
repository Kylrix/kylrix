// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  loaderData: { applicationId: '' } as { applicationId: string },
  search: {} as Record<string, string | undefined>,
  getDiscordConfig: vi.fn(),
  staticPageHead: vi.fn((key: string) => ({ head: key })),
}))

vi.mock('@tanstack/react-router', () => ({
  createFileRoute: (path: string) => (options: Record<string, unknown>) => ({
    path,
    ...options,
    useLoaderData: () => mocks.loaderData,
    useSearch: () => mocks.search,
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

vi.mock('../server/connect', () => ({
  getDiscordConfig: mocks.getDiscordConfig,
}))

import { Route } from './connect.discord'

const Page = (Route as any).component as () => ReactNode
const location = { href: '' }

beforeEach(() => {
  vi.clearAllMocks()
  vi.useRealTimers()
  mocks.loaderData = { applicationId: '' }
  mocks.search = {}
  mocks.getDiscordConfig.mockResolvedValue({ applicationId: 'builtin-app' })
  location.href = ''
  Object.defineProperty(window, 'location', { value: location, configurable: true })
  Object.defineProperty(navigator, 'clipboard', {
    value: { writeText: vi.fn().mockResolvedValue(undefined) },
    configurable: true,
  })
})

afterEach(() => {
  vi.useRealTimers()
})

describe('discord connect route', () => {
  it('provides head metadata, validates search params, and loads config', async () => {
    expect((Route as any).head()).toEqual({ head: 'connectDiscord' })
    expect(
      (Route as any).validateSearch({
        client_id: 'a',
        app_id: 'b',
        auto: 'true',
        redirect: 'true',
        other: 1,
      }),
    ).toEqual({ client_id: 'a', app_id: 'b', auto: 'true', redirect: 'true' })
    expect(
      (Route as any).validateSearch({ client_id: 1, app_id: null, auto: 2, redirect: {} }),
    ).toEqual({
      client_id: undefined,
      app_id: undefined,
      auto: undefined,
      redirect: undefined,
    })
    await expect((Route as any).loader()).resolves.toEqual({ applicationId: 'builtin-app' })
    expect(mocks.getDiscordConfig).toHaveBeenCalled()
  })

  it('renders a manual app id flow and generates an install link', () => {
    const { container } = render(<Page />)
    expect(screen.getByText(/Set DISCORD_APPLICATION_ID/)).toBeInTheDocument()
    const input = screen.getByPlaceholderText('Paste Discord Application ID')
    expect(input).toHaveValue('')
    expect(screen.getByRole('button', { name: 'Generate link' })).toBeInTheDocument()

    fireEvent.change(input, { target: { value: '  12345  ' } })
    expect(input).toHaveValue('12345')
    expect(screen.getByRole('button', { name: 'Generate link' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Generate link' }))
    const link = screen.getByRole('link', { name: /Add to Discord/ })
    expect(link).toHaveAttribute(
      'href',
      'https://discord.com/oauth2/authorize?client_id=12345&scope=bot+applications.commands&permissions=277025778752&integration_type=0',
    )
    expect(container.querySelector('input')).toBeNull()
  })

  it('uses search client id, app id, and config precedence', () => {
    mocks.search = { client_id: 'client', app_id: 'app' }
    const client = render(<Page />)
    expect(screen.getByRole('link', { name: /Add to Discord/ })).toHaveAttribute(
      'href',
      expect.stringContaining('client_id=client'),
    )
    client.unmount()

    mocks.search = { app_id: 'app' }
    const app = render(<Page />)
    expect(screen.getByRole('link', { name: /Add to Discord/ })).toHaveAttribute(
      'href',
      expect.stringContaining('client_id=app'),
    )
    app.unmount()

    mocks.search = {}
    mocks.loaderData = { applicationId: 'configured' }
    render(<Page />)
    expect(screen.getByRole('link', { name: /Add to Discord/ })).toHaveAttribute(
      'href',
      expect.stringContaining('client_id=configured'),
    )
  })

  it('auto redirects only when requested and a url exists', () => {
    mocks.search = { auto: 'true' }
    mocks.loaderData = { applicationId: 'abc' }
    const first = render(<Page />)
    expect(location.href).toContain('client_id=abc')
    first.unmount()

    location.href = ''
    mocks.search = { redirect: 'true' }
    mocks.loaderData = { applicationId: '' }
    const second = render(<Page />)
    expect(location.href).toBe('')
    second.unmount()

    location.href = ''
    mocks.search = { auto: 'false' }
    mocks.loaderData = { applicationId: 'abc' }
    render(<Page />)
    expect(location.href).toBe('')
  })

  it('copies slash commands and resets the copied state after two seconds', () => {
    vi.useFakeTimers()
    render(<Page />)
    const pair = screen.getByRole('button', { name: /\/pair/ })
    fireEvent.click(pair)
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith('/pair')
    expect(pair.querySelector('.lucide-check')).not.toBeNull()
    expect(pair.querySelector('.lucide-copy')).toBeNull()

    act(() => {
      vi.advanceTimersByTime(2000)
    })
    expect(pair.querySelector('.lucide-check')).toBeNull()
    expect(pair.querySelector('.lucide-copy')).not.toBeNull()
  })
})
