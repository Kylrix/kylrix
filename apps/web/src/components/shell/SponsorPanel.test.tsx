// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'

type BadgeDef = {
  id: string
  tier: string
  name: string
  description: string
  minAmountUsd: number
  icon: string
  color: string
}

const baseDefinitions = (): Record<string, BadgeDef> => ({
  sponsor_supporter: {
    id: 'sponsor_supporter',
    tier: 'supporter',
    name: 'Kylrix Supporter',
    description: 'Community support.',
    minAmountUsd: 5,
    icon: 'heart',
    color: '#EC4899',
  },
  sponsor_patron: {
    id: 'sponsor_patron',
    tier: 'patron',
    name: 'Sovereign Patron',
    description: 'Ongoing support.',
    minAmountUsd: 25,
    icon: 'sparkles',
    color: '#6366F1',
  },
  sponsor_builder: {
    id: 'sponsor_builder',
    tier: 'builder',
    name: 'Ecosystem Builder',
    description: 'Major support.',
    minAmountUsd: 100,
    icon: 'hammer',
    color: '#10B981',
  },
  sponsor_sovereign: {
    id: 'sponsor_sovereign',
    tier: 'sovereign',
    name: 'Founding Sponsor',
    description: 'Top-tier support.',
    minAmountUsd: 500,
    icon: 'crown',
    color: '#F59E0B',
  },
})

const mocks = vi.hoisted(() => ({
  panelConfig: null as null | {
    key: string
    width: number
    presentation: string
    mobileHeight: number
    onClose: () => void
    render: (api: { close: (result?: unknown) => void }) => ReactNode
  },
  api: { close: vi.fn() },
  onClose: vi.fn(),
  getSponsorPageData: vi.fn(),
  createSponsorshipCheckout: vi.fn(),
  assign: vi.fn(),
  badgeDefinitions: {} as Record<string, BadgeDef>,
  resolveBadgeForAmount: vi.fn(),
}))

vi.mock('../sidebar/NativeSidebar', () => ({
  useSidebarPanel: (_open: boolean, config: NonNullable<typeof mocks.panelConfig>) => {
    mocks.panelConfig = config
  },
}))

vi.mock('../../server/sponsorship', () => ({
  getSponsorPageData: mocks.getSponsorPageData,
  createSponsorshipCheckout: mocks.createSponsorshipCheckout,
}))

vi.mock('../../lib/sponsorship-badges', () => ({
  SPONSOR_BADGE_DEFINITIONS: mocks.badgeDefinitions,
  resolveBadgeForAmount: mocks.resolveBadgeForAmount,
}))

import { SponsorPanel } from './SponsorPanel'

const defaultPageData = {
  sponsors: [],
  badges: [],
  viewerName: null,
  signedIn: true,
}

const resetBadgeModule = () => {
  for (const key of Object.keys(mocks.badgeDefinitions)) delete mocks.badgeDefinitions[key]
  Object.assign(mocks.badgeDefinitions, baseDefinitions())
  mocks.resolveBadgeForAmount.mockReset()
  mocks.resolveBadgeForAmount.mockImplementation((amount: number) => {
    if (amount >= 500) return mocks.badgeDefinitions.sponsor_sovereign ?? null
    if (amount >= 100) return mocks.badgeDefinitions.sponsor_builder ?? null
    if (amount >= 25) return mocks.badgeDefinitions.sponsor_patron ?? null
    if (amount >= 5) return mocks.badgeDefinitions.sponsor_supporter ?? null
    return null
  })
}

const flush = async () => {
  await act(async () => {
    await Promise.resolve()
    await Promise.resolve()
    await Promise.resolve()
  })
}

const createDeferred = <T,>() => {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

const renderPanel = (signedIn = true) => {
  const view = render(<SponsorPanel open onClose={mocks.onClose} signedIn={signedIn} />)
  const panel = mocks.panelConfig!
  const content = render(<>{panel.render(mocks.api)}</>)
  return {
    unmount: () => {
      content.unmount()
      view.unmount()
    },
  }
}

let originalLocation: PropertyDescriptor | undefined

beforeEach(() => {
  vi.clearAllMocks()
  mocks.panelConfig = null
  mocks.getSponsorPageData.mockReset()
  mocks.getSponsorPageData.mockResolvedValue(defaultPageData)
  mocks.createSponsorshipCheckout.mockReset()
  mocks.createSponsorshipCheckout.mockResolvedValue({
    ok: true,
    url: 'https://checkout.example',
  })
  resetBadgeModule()
  originalLocation = Object.getOwnPropertyDescriptor(window, 'location')
  Object.defineProperty(window, 'location', {
    configurable: true,
    value: {
      assign: mocks.assign,
      reload: vi.fn(),
      origin: 'http://localhost',
      href: 'http://localhost/',
    },
  })
})

afterEach(() => {
  if (originalLocation) Object.defineProperty(window, 'location', originalLocation)
})

describe('SponsorPanel', () => {
  it('configures the panel, loads sponsor data, and submits trimmed checkout details', async () => {
    mocks.getSponsorPageData.mockResolvedValue({
      sponsors: [],
      badges: [
        {
          id: 'badge-1',
          badgeId: 'sponsor_patron',
          tier: 'patron',
          name: 'Backer Badge',
          description: null,
          icon: 'sparkles',
          awardedAt: null,
          sponsorshipId: null,
        },
      ],
      viewerName: 'Viewer',
      signedIn: true,
    })
    const pendingCheckout = createDeferred<{ ok: true; url: string }>()
    const { unmount } = renderPanel(true)

    expect(mocks.panelConfig).toMatchObject({
      key: 'sponsor',
      width: 520,
      presentation: 'bottom',
      mobileHeight: 60,
      onClose: mocks.onClose,
    })
    expect(screen.queryByText(/You can sponsor as a guest/)).not.toBeInTheDocument()
    expect(screen.getByPlaceholderText('Your name or handle')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Sponsor $25' })).toBeEnabled()

    await flush()

    expect(screen.getByText('Your badges')).toBeInTheDocument()
    expect(screen.getByText('Backer Badge')).toBeInTheDocument()
    const nameInput = screen.getByDisplayValue('Viewer')
    expect(nameInput).toHaveAttribute('placeholder', 'Viewer')

    fireEvent.click(screen.getByRole('button', { name: /Supporter/ }))
    expect(screen.getByRole('spinbutton')).toHaveValue(5)
    fireEvent.click(screen.getByRole('button', { name: /Founding Sponsor/ }))
    expect(screen.getByRole('spinbutton')).toHaveValue(500)
    fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '25' } })
    expect(screen.getByRole('spinbutton')).toHaveValue(25)

    fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '' } })
    expect(screen.getByRole('button', { name: 'Sponsor $0' })).toBeDisabled()
    fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '25' } })

    fireEvent.click(screen.getByRole('button', { name: /Show my sponsorship/ }))
    fireEvent.change(nameInput, { target: { value: '  Bob  ' } })
    fireEvent.change(screen.getByPlaceholderText('https://'), {
      target: { value: '  https://bob.dev  ' },
    })
    fireEvent.change(screen.getByPlaceholderText('Optional message for the sponsor wall'), {
      target: { value: '  hi  ' },
    })
    fireEvent.click(screen.getByRole('button', { name: /Sponsor anonymously/ }))
    expect(nameInput).toBeDisabled()

    mocks.createSponsorshipCheckout.mockReturnValue(pendingCheckout.promise)
    const submitButton = screen.getByRole('button', { name: 'Sponsor $25' })
    act(() => {
      submitButton.click()
      submitButton.click()
    })
    expect(mocks.createSponsorshipCheckout).toHaveBeenCalledTimes(1)
    expect(mocks.createSponsorshipCheckout).toHaveBeenCalledWith({
      data: {
        amountUsd: 25,
        tier: 'patron',
        sponsorName: 'Bob',
        sponsorUrl: 'https://bob.dev',
        sponsorMessage: 'hi',
        isPublic: false,
        isAnonymous: true,
        method: 'CRYPTO',
      },
    })
    expect(screen.getByRole('button', { name: /Starting checkout/ })).toBeDisabled()

    await act(async () => {
      pendingCheckout.resolve({ ok: true, url: 'https://pay.example' })
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(mocks.assign).toHaveBeenCalledWith('https://pay.example')
    expect(screen.getByRole('button', { name: 'Sponsor $25' })).toBeEnabled()

    fireEvent.click(screen.getByRole('button', { name: 'Close sponsor panel' }))
    expect(mocks.api.close).toHaveBeenCalledWith(undefined)
    expect(mocks.onClose).toHaveBeenCalledTimes(1)
    unmount()
  })

  it('submits fallback values and surfaces server and network errors', async () => {
    const { unmount } = renderPanel(true)
    await flush()
    expect(screen.queryByText('Your badges')).not.toBeInTheDocument()
    expect(screen.getByPlaceholderText('Your name or handle')).toBeInTheDocument()

    expect(screen.getByText('Badge')).toBeInTheDocument()
    fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '2' } })
    expect(screen.queryByText('Badge')).not.toBeInTheDocument()

    mocks.createSponsorshipCheckout.mockResolvedValueOnce({
      ok: false,
      error: 'Server refused',
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Sponsor $2' }))
      await Promise.resolve()
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(mocks.createSponsorshipCheckout).toHaveBeenCalledWith({
      data: {
        amountUsd: 2,
        tier: 'supporter',
        sponsorName: null,
        sponsorUrl: null,
        sponsorMessage: null,
        isPublic: true,
        isAnonymous: false,
        method: 'CRYPTO',
      },
    })
    expect(screen.getByText('Server refused')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Supporter/ }))
    expect(screen.queryByText('Server refused')).not.toBeInTheDocument()
    expect(screen.getByRole('spinbutton')).toHaveValue(5)

    mocks.createSponsorshipCheckout.mockRejectedValueOnce(new Error('network'))
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Sponsor $5' }))
      await Promise.resolve()
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(
      screen.getByText('Could not start sponsorship checkout. Please try again.'),
    ).toBeInTheDocument()

    fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '3' } })
    expect(
      screen.queryByText('Could not start sponsorship checkout. Please try again.'),
    ).not.toBeInTheDocument()
    unmount()
  })

  it('handles guest rendering, pending edits, cancellation, and failed loads', async () => {
    const pendingData = createDeferred<Record<string, unknown>>()
    mocks.getSponsorPageData.mockReturnValueOnce(pendingData.promise)
    const first = renderPanel(false)

    expect(screen.getByText(/You can sponsor as a guest/)).toBeInTheDocument()
    const nameInput = screen.getByPlaceholderText('Your name or handle')
    fireEvent.change(nameInput, { target: { value: 'Typed Name' } })

    await act(async () => {
      pendingData.resolve({
        sponsors: [],
        badges: [
          {
            id: 'badge-1',
            badgeId: 'sponsor_patron',
            tier: 'patron',
            name: 'Backer Badge',
            description: null,
            icon: null,
            awardedAt: null,
            sponsorshipId: null,
          },
        ],
        viewerName: 'Viewer',
        signedIn: false,
      })
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(nameInput).toHaveValue('Typed Name')
    expect(nameInput).toHaveAttribute('placeholder', 'Viewer')
    expect(screen.getByText('Backer Badge')).toBeInTheDocument()
    first.unmount()

    const cancelledData = createDeferred<Record<string, unknown>>()
    mocks.getSponsorPageData.mockReturnValueOnce(cancelledData.promise)
    const second = renderPanel(true)
    second.unmount()
    await act(async () => {
      cancelledData.resolve({
        sponsors: [],
        badges: [],
        viewerName: 'Late Viewer',
        signedIn: true,
      })
      await Promise.resolve()
      await Promise.resolve()
    })

    mocks.getSponsorPageData.mockRejectedValueOnce(new Error('offline'))
    const third = renderPanel(true)
    await flush()
    expect(screen.getByPlaceholderText('Your name or handle')).toBeInTheDocument()
    third.unmount()
  })

  it('handles missing badge definitions and unknown badge icons', () => {
    delete mocks.badgeDefinitions.sponsor_patron
    mocks.resolveBadgeForAmount.mockImplementation((amount: number) =>
      amount >= 25
        ? {
            id: 'sponsor_patron',
            tier: 'patron',
            name: 'Sovereign Patron',
            description: '',
            minAmountUsd: 25,
            icon: 'sparkles',
            color: '#6366F1',
          }
        : null,
    )
    const first = renderPanel(true)
    expect(screen.queryByText('Sovereign Patron')).not.toBeInTheDocument()
    first.unmount()

    resetBadgeModule()
    mocks.badgeDefinitions.sponsor_custom = {
      id: 'sponsor_custom',
      tier: 'custom',
      name: 'Custom Backer',
      description: '',
      minAmountUsd: 1,
      icon: 'medal',
      color: '#123456',
    }
    mocks.resolveBadgeForAmount.mockImplementation(
      () => mocks.badgeDefinitions.sponsor_custom,
    )
    const second = renderPanel(true)
    expect(screen.getByText('Custom Backer')).toBeInTheDocument()
    second.unmount()
  })
})
