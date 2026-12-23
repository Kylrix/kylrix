// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  loaderData: null as any,
  createSponsorshipCheckout: vi.fn(),
  getSponsorPageData: vi.fn(),
  staticPageHead: vi.fn((key: string) => ({ head: key })),
  topbarSignedIn: null as boolean | null,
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

vi.mock('../lib/site-meta', () => ({ staticPageHead: mocks.staticPageHead }))
vi.mock('../server/sponsorship', () => ({
  createSponsorshipCheckout: mocks.createSponsorshipCheckout,
  getSponsorPageData: mocks.getSponsorPageData,
}))
vi.mock('../components/shell/Topbar', () => ({
  Topbar: ({ signedIn }: { signedIn: boolean }) => {
    mocks.topbarSignedIn = signedIn
    return <div data-testid="topbar" data-signed-in={String(signedIn)} />
  },
}))

vi.mock('../lib/sponsorship-badges', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../lib/sponsorship-badges')>()
  return {
    ...actual,
    SPONSOR_BADGE_DEFINITIONS: {
      ...actual.SPONSOR_BADGE_DEFINITIONS,
      sponsor_custom: {
        id: 'sponsor_custom',
        tier: 'custom',
        name: 'Custom Badge',
        description: 'Custom sponsor badge',
        minAmountUsd: 1000,
        icon: 'mystery',
        color: '#123456',
      },
    },
  }
})

import { Route } from './sponsor'
import { SPONSOR_BADGE_DEFINITIONS } from '../lib/sponsorship-badges'

const Page = (Route as any).component as () => ReactNode
const location = { assign: vi.fn() }

const sponsor = (overrides: Record<string, unknown> = {}) => ({
  id: 's1',
  userId: null,
  sponsorName: 'Ada',
  sponsorUrl: 'https://ada.dev',
  sponsorMessage: 'Great work',
  amount: 25,
  currency: 'USD',
  provider: 'crypto',
  tier: 'patron',
  status: 'completed',
  txHash: null,
  isPublic: true,
  isAnonymous: false,
  createdAt: '2024-01-02T00:00:00.000Z',
  ...overrides,
})

const badge = (overrides: Record<string, unknown> = {}) => ({
  id: 'b1',
  badgeId: 'sponsor_patron',
  tier: 'patron',
  name: 'My Badge',
  description: null,
  icon: 'sparkles',
  awardedAt: null,
  sponsorshipId: null,
  ...overrides,
})

beforeEach(() => {
  vi.clearAllMocks()
  mocks.loaderData = { sponsors: [], badges: [], viewerName: null, signedIn: false }
  mocks.createSponsorshipCheckout.mockResolvedValue({ ok: false, error: 'Unavailable' })
  mocks.getSponsorPageData.mockResolvedValue({ sponsors: [], badges: [], viewerName: null, signedIn: false })
  mocks.topbarSignedIn = null
  location.assign = vi.fn()
  Object.defineProperty(window, 'location', { value: location, configurable: true })
})

const flush = async () => {
  await Promise.resolve()
  await Promise.resolve()
}

describe('sponsor route', () => {
  it('exposes metadata and loads page data', async () => {
    expect((Route as any).head()).toEqual({ head: 'sponsor' })
    const data = { sponsors: [], badges: [], viewerName: 'Ada', signedIn: true }
    mocks.getSponsorPageData.mockResolvedValueOnce(data)
    await expect((Route as any).loader()).resolves.toEqual(data)
  })

  it('renders badges, definitions, and sponsor wall details', () => {
    mocks.loaderData = {
      sponsors: [
        sponsor(),
        sponsor({
          id: 's2',
          sponsorName: null,
          sponsorUrl: null,
          sponsorMessage: null,
          createdAt: '',
          tier: 'mystery',
          amount: 10.5,
        }),
      ],
      badges: [
        badge(),
        badge({ id: 'b2', name: undefined, tier: null, badgeId: 'custom' }),
      ],
      viewerName: 'Viewer',
      signedIn: true,
    }
    const { container } = render(<Page />)
    expect(mocks.topbarSignedIn).toBe(true)
    expect(screen.getByText('My Badge')).toBeInTheDocument()
    expect(screen.getAllByText('Kylrix Supporter').length).toBeGreaterThan(0)
    expect(screen.getAllByText('My Badge').length).toBeGreaterThan(0)
    expect(screen.getByText('Back home')).toBeInTheDocument()
    expect(screen.getByText('Wall of sponsors')).toBeInTheDocument()
    expect(screen.getByText('2')).toBeInTheDocument()
    expect(screen.getAllByText('Custom Badge').length).toBeGreaterThan(0)
    expect(screen.getByText('$1000+')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Wall of sponsors/ }))
    expect(screen.getByText('Ada')).toBeInTheDocument()
    expect(screen.getByTitle('Visit website')).toHaveAttribute('href', 'https://ada.dev')
    expect(screen.getByText(/Great work/)).toBeInTheDocument()
    expect(screen.getByText('$25.00 USD')).toBeInTheDocument()
    expect(screen.getByText('Supporter')).toBeInTheDocument()
    expect(screen.getByText('$10.50 USD')).toBeInTheDocument()
  })

  it('renders an empty wall and switches back to sponsoring', () => {
    render(<Page />)
    expect(mocks.topbarSignedIn).toBe(false)
    const wallButtons = screen.getAllByRole('button', { name: /Wall of sponsors/ })
    fireEvent.click(wallButtons[0])
    expect(screen.getByText('Be the first founding sponsor on the wall.')).toBeInTheDocument()
    const become = screen.getAllByRole('button', { name: 'Become a sponsor' })
    fireEvent.click(become[0])
    expect(screen.getByText('Choose a sponsorship tier')).toBeInTheDocument()
    fireEvent.click(screen.getAllByRole('button', { name: /Wall of sponsors/ })[0])
    fireEvent.click(screen.getAllByRole('button', { name: 'Become a sponsor' })[1])
    expect(screen.getByText('Choose a sponsorship tier')).toBeInTheDocument()
  })

  it('handles tier selection, badge fallback, and missing definitions', () => {
    const definitions = SPONSOR_BADGE_DEFINITIONS as Record<string, any>
    const saved = definitions.sponsor_builder
    delete definitions.sponsor_builder
    try {
      mocks.loaderData = {
        sponsors: [],
        badges: [badge({ tier: 'builder' })],
        viewerName: null,
        signedIn: false,
      }
      const { container } = render(<Page />)
      fireEvent.click(screen.getByRole('button', { name: /\$5 Supporter/ }))
      fireEvent.click(screen.getByRole('button', { name: /\$500 Founding Sponsor/ }))
      expect(screen.getAllByText('Founding Sponsor').length).toBeGreaterThan(0)
      const amountInput = container.querySelector('input[type="number"]') as HTMLInputElement
      expect(amountInput).toHaveValue(500)
      expect(screen.getByText('Badge')).toBeInTheDocument()
      fireEvent.change(amountInput, { target: { value: '2' } })
      expect(amountInput).toHaveValue(2)
      expect(screen.queryByText('Badge')).not.toBeInTheDocument()
      fireEvent.change(amountInput, { target: { value: '' } })
      expect(amountInput).toHaveValue(null)
    } finally {
      definitions.sponsor_builder = saved
    }
  })

  it('submits sponsorship details, shows busy state, and handles results and errors', async () => {
    mocks.loaderData = {
      sponsors: [],
      badges: [],
      viewerName: 'Viewer',
      signedIn: true,
    }
    const { container } = render(<Page />)
    const amountInput = container.querySelector('input[type="number"]') as HTMLInputElement
    const nameInput = screen.getByLabelText('Display name') as HTMLInputElement
    const urlInput = screen.getByLabelText('Website or social link') as HTMLInputElement
    const messageInput = screen.getByLabelText('Public message') as HTMLTextAreaElement
    expect(nameInput).toHaveValue('Viewer')
    expect(nameInput).toHaveAttribute('placeholder', 'Viewer')

    fireEvent.change(amountInput, { target: { value: '2' } })
    expect(screen.queryByText('Badge')).not.toBeInTheDocument()
    mocks.createSponsorshipCheckout.mockResolvedValueOnce({ ok: false, error: 'Checkout failed' })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Sponsor with crypto/ }))
      await flush()
    })
    expect(mocks.createSponsorshipCheckout).toHaveBeenLastCalledWith({
      data: {
        amountUsd: 2,
        tier: 'supporter',
        sponsorName: 'Viewer',
        sponsorUrl: null,
        sponsorMessage: null,
        isPublic: true,
        isAnonymous: false,
        method: 'CRYPTO',
      },
    })
    expect(screen.getByText('Checkout failed')).toBeInTheDocument()

    fireEvent.change(amountInput, { target: { value: '150' } })
    expect(screen.queryByText('Checkout failed')).not.toBeInTheDocument()
    fireEvent.change(nameInput, { target: { value: '  Ada  ' } })
    fireEvent.change(urlInput, { target: { value: '  https://ada.dev  ' } })
    fireEvent.change(messageInput, { target: { value: '  Keep going  ' } })
    fireEvent.click(screen.getByRole('checkbox', { name: 'Show on the public wall' }))
    expect(screen.getByRole('checkbox', { name: 'Show on the public wall' })).not.toBeChecked()

    let resolveCheckout!: (value: unknown) => void
    mocks.createSponsorshipCheckout.mockReturnValueOnce(
      new Promise((resolve) => { resolveCheckout = resolve }),
    )
    fireEvent.click(screen.getByRole('button', { name: /Sponsor with crypto/ }))
    expect(screen.getByRole('button', { name: /Opening checkout/ })).toBeDisabled()
    await act(async () => {
      resolveCheckout({ ok: true, url: 'https://checkout.example/abc' })
      await flush()
    })
    expect(location.assign).toHaveBeenCalledWith('https://checkout.example/abc')
    expect(mocks.createSponsorshipCheckout).toHaveBeenLastCalledWith({
      data: {
        amountUsd: 150,
        tier: 'builder',
        sponsorName: 'Ada',
        sponsorUrl: 'https://ada.dev',
        sponsorMessage: 'Keep going',
        isPublic: false,
        isAnonymous: false,
        method: 'CRYPTO',
      },
    })

    mocks.createSponsorshipCheckout.mockRejectedValueOnce(new Error('offline'))
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Sponsor with crypto/ }))
      await flush()
    })
    expect(
      screen.getByText('Could not start sponsorship checkout. Please try again.'),
    ).toBeInTheDocument()
  })

  it('handles anonymous recognition and disabled fields', async () => {
    mocks.loaderData = {
      sponsors: [],
      badges: [],
      viewerName: null,
      signedIn: false,
    }
    render(<Page />)
    const nameInput = screen.getByLabelText('Display name')
    const urlInput = screen.getByLabelText('Website or social link')
    const publicBox = screen.getByRole('checkbox', { name: 'Show on the public wall' }) as HTMLInputElement
    const anonymousBox = screen.getByRole('checkbox', { name: 'Stay anonymous' }) as HTMLInputElement
    expect(nameInput).toHaveAttribute('placeholder', 'Your name or handle')
    expect(publicBox).toBeChecked()

    fireEvent.click(anonymousBox)
    expect(anonymousBox).toBeChecked()
    expect(publicBox).not.toBeChecked()
    expect(publicBox).toBeDisabled()
    expect(nameInput).toBeDisabled()
    expect(urlInput).toBeDisabled()

    mocks.createSponsorshipCheckout.mockResolvedValueOnce({ ok: true, url: 'https://pay.example' })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Sponsor with crypto/ }))
      await flush()
    })
    expect(mocks.createSponsorshipCheckout).toHaveBeenLastCalledWith({
      data: {
        amountUsd: 25,
        tier: 'patron',
        sponsorName: null,
        sponsorUrl: null,
        sponsorMessage: null,
        isPublic: false,
        isAnonymous: true,
        method: 'CRYPTO',
      },
    })

    fireEvent.click(anonymousBox)
    expect(anonymousBox).not.toBeChecked()
    expect(publicBox).not.toBeDisabled()
    fireEvent.click(publicBox)
    expect(publicBox).toBeChecked()
  })

  it('disables the submit button below the minimum amount', () => {
    const { container } = render(<Page />)
    const amountInput = container.querySelector('input[type="number"]') as HTMLInputElement
    fireEvent.change(amountInput, { target: { value: '0' } })
    expect(screen.getByRole('button', { name: /Sponsor with crypto/ })).toBeDisabled()
  })
})
