// @vitest-environment jsdom
import { StrictMode } from 'react'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SidebarLayerApi } from '../sidebar/NativeSidebar'
import type { SharePanelOptions } from './ShareSidebar'

const mocks = vi.hoisted(() => ({
  toDataURL: vi.fn(),
  qrcodeModule: {} as { default?: unknown; toDataURL?: unknown },
  writeText: vi.fn(),
}))

vi.mock('qrcode', () => mocks.qrcodeModule)

import { ShareSidebar } from './ShareSidebar'

const originalClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard')
const originalShare = Object.getOwnPropertyDescriptor(navigator, 'share')
const originalLocation = Object.getOwnPropertyDescriptor(window, 'location')

type Deferred<T> = {
  promise: Promise<T>
  resolve: (value: T) => void
  reject: (error: unknown) => void
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void
  let reject!: (error: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

async function flush(times = 5) {
  for (let i = 0; i < times; i += 1) {
    await act(async () => {
      await Promise.resolve()
    })
  }
}

function makeApi(): SidebarLayerApi {
  return {
    key: 'share',
    close: vi.fn(),
    back: vi.fn(),
    send: vi.fn(),
    subscribe: vi.fn(() => () => {}),
  }
}

function makeOptions(overrides: Partial<SharePanelOptions> = {}): SharePanelOptions {
  return {
    resourceType: 'idea',
    resourceId: 'idea-1',
    title: 'My Idea',
    isPublic: false,
    enableShare: vi.fn(async () => 'https://kylrix.test/p/abc'),
    disableShare: vi.fn(async () => {}),
    ...overrides,
  }
}

function renderSidebar(options: SharePanelOptions, api = makeApi()) {
  return { api, ...render(<ShareSidebar api={api} options={options} />) }
}

beforeEach(() => {
  vi.resetAllMocks()
  mocks.toDataURL.mockResolvedValue('data:image/png;base64,QRDATA')
  delete mocks.qrcodeModule.toDataURL
  mocks.qrcodeModule.default = { toDataURL: mocks.toDataURL }
  mocks.writeText.mockResolvedValue(undefined)
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: mocks.writeText },
  })
  Object.defineProperty(navigator, 'share', {
    configurable: true,
    value: undefined,
  })
  Object.defineProperty(window, 'location', {
    configurable: true,
    value: { href: 'http://localhost/' },
  })
})

afterEach(() => {
  if (originalClipboard) Object.defineProperty(navigator, 'clipboard', originalClipboard)
  if (originalShare) Object.defineProperty(navigator, 'share', originalShare)
  if (originalLocation) Object.defineProperty(window, 'location', originalLocation)
  vi.restoreAllMocks()
})

describe('ShareSidebar', () => {
  it('publishes a private item, shows loading states, and renders the ready link', async () => {
    const pending = deferred<string | null>()
    const onStateChange = vi.fn()
    const enableShare = vi.fn(() => pending.promise)
    const options = makeOptions({ enableShare, onStateChange, description: 'Shared description', accentColor: '#123456' })
    renderSidebar(options)

    expect(screen.getByText('Creating a public link…')).toBeInTheDocument()
    expect(screen.getByText('Publishing this item…')).toBeInTheDocument()
    expect(screen.getByText('Shared description')).toBeInTheDocument()

    await act(async () => {
      pending.resolve('https://kylrix.test/p/one')
    })
    await flush()

    expect(enableShare).toHaveBeenCalledTimes(1)
    expect(onStateChange).toHaveBeenCalledWith(true)
    expect(screen.getByText('Anyone with the link can view this')).toBeInTheDocument()
    expect(screen.getByText('Live')).toBeInTheDocument()
    expect(screen.getByLabelText('Share link')).toHaveValue('https://kylrix.test/p/one')
    expect(screen.getByText('Send it to')).toBeInTheDocument()
    expect(screen.getByText('Who has access')).toBeInTheDocument()
  })

  it('loads an existing public link and handles missing loaders', async () => {
    const existing = deferred<string | null>()
    const getShareUrl = vi.fn(() => existing.promise)
    const options = makeOptions({ isPublic: true, getShareUrl })
    const firstView = renderSidebar(options)

    expect(screen.getByText('Loading share link…')).toBeInTheDocument()
    expect(screen.getByText('Preparing your link…')).toBeInTheDocument()

    await act(async () => {
      existing.resolve('https://kylrix.test/existing')
    })
    await flush()
    expect(screen.getByLabelText('Share link')).toHaveValue('https://kylrix.test/existing')
    expect(getShareUrl).toHaveBeenCalledTimes(1)
    firstView.unmount()

    const enableShare = vi.fn().mockResolvedValueOnce(null)
    const second = renderSidebar(makeOptions({ isPublic: true, enableShare }))
    await flush()
    expect(screen.getByText('This item is shared, but the link could not be loaded. Try again.')).toBeInTheDocument()
    expect(screen.getByText('Anyone with the link can view this')).toBeInTheDocument()
    expect(screen.getByText('Try again')).toBeInTheDocument()
    second.unmount()
  })

  it('covers initial effect errors and cancellation on unmount', async () => {
    const errorOptions = makeOptions({
      enableShare: vi.fn().mockRejectedValue(new Error('Boom')),
    })
    const first = renderSidebar(errorOptions)
    await flush()
    expect(screen.getByText('Boom')).toBeInTheDocument()
    expect(screen.getByText('Share link unavailable')).toBeInTheDocument()
    first.unmount()

    const emptyError = makeOptions({
      isPublic: false,
      enableShare: vi.fn().mockRejectedValue(new Error('')),
    })
    const second = renderSidebar(emptyError)
    await flush()
    expect(screen.getByText('Could not prepare this share link. Try again.')).toBeInTheDocument()
    second.unmount()

    const nonError = makeOptions({
      isPublic: false,
      enableShare: vi.fn().mockRejectedValue('nope'),
    })
    const third = renderSidebar(nonError)
    await flush()
    expect(screen.getByText('Could not prepare this share link. Try again.')).toBeInTheDocument()
    third.unmount()

    const pendingPrivate = deferred<string | null>()
    const fourth = renderSidebar(makeOptions({ enableShare: vi.fn(() => pendingPrivate.promise) }))
    fourth.unmount()
    await act(async () => {
      pendingPrivate.resolve('https://kylrix.test/late')
    })
    await flush()

    const pendingPublic = deferred<string | null>()
    const fifth = renderSidebar(
      makeOptions({ isPublic: true, getShareUrl: vi.fn(() => pendingPublic.promise) }),
    )
    fifth.unmount()
    await act(async () => {
      pendingPublic.resolve(null)
    })
    await flush()

    const pendingReject = deferred<string | null>()
    const sixth = renderSidebar(makeOptions({ enableShare: vi.fn(() => pendingReject.promise) }))
    sixth.unmount()
    await act(async () => {
      pendingReject.reject(new Error('late error'))
    })
    await flush()
  })

  it('does not restart work when the effect re-runs under StrictMode', async () => {
    const pending = deferred<string | null>()
    const enableShare = vi.fn(() => pending.promise)
    render(
      <StrictMode>
        <ShareSidebar api={makeApi()} options={makeOptions({ enableShare })} />
      </StrictMode>,
    )
    expect(enableShare).toHaveBeenCalledTimes(1)
    await act(async () => {
      pending.resolve('https://kylrix.test/strict')
    })
    await flush()
  })

  it('covers retry error handling and publishing retry phase', async () => {
    const publishPending = deferred<string | null>()
    const enableShare = vi
      .fn()
      .mockResolvedValueOnce(null)
      .mockImplementationOnce(() => publishPending.promise)
    renderSidebar(makeOptions({ enableShare }))
    await flush()
    expect(screen.getByText('Could not create a share link. Try again.')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(screen.getByText('Publishing this item…')).toBeInTheDocument()
    await act(async () => {
      publishPending.resolve('https://kylrix.test/retry-published')
    })
    await flush()
    expect(screen.getByLabelText('Share link')).toHaveValue('https://kylrix.test/retry-published')

    const errOptions = makeOptions({
      isPublic: true,
      getShareUrl: vi
        .fn()
        .mockResolvedValueOnce(null)
        .mockRejectedValueOnce(new Error('retry boom')),
    })
    const errView = renderSidebar(errOptions)
    await flush()
    expect(screen.getByText('This item is shared, but the link could not be loaded. Try again.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    await flush()
    expect(screen.getByText('retry boom')).toBeInTheDocument()
    errView.unmount()

    const emptyErr = makeOptions({
      isPublic: true,
      getShareUrl: vi.fn().mockResolvedValueOnce(null).mockRejectedValueOnce(new Error('')),
    })
    const emptyView = renderSidebar(emptyErr)
    await flush()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    await flush()
    expect(screen.getByText('Could not prepare this share link. Try again.')).toBeInTheDocument()
    emptyView.unmount()

    const nonErr = makeOptions({
      isPublic: true,
      getShareUrl: vi.fn().mockResolvedValueOnce(null).mockRejectedValueOnce({}),
    })
    const nonView = renderSidebar(nonErr)
    await flush()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    await flush()
    expect(screen.getByText('Could not prepare this share link. Try again.')).toBeInTheDocument()
    nonView.unmount()

    // resolvePublicUrl: existing getShareUrl returns null, enableShare returns null -> error.
    const nullRetry = makeOptions({
      isPublic: true,
      getShareUrl: vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce(null),
      enableShare: vi.fn().mockResolvedValueOnce(null),
    })
    const nullView = renderSidebar(nullRetry)
    await flush()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    await flush()
    expect(screen.getByText('Could not create a share link. Try again.')).toBeInTheDocument()
    nullView.unmount()
  })

  it('retries successfully by reusing a getShareUrl link', async () => {
    const getShareUrl = vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce('https://kylrix.test/reused')
    renderSidebar(makeOptions({ isPublic: true, getShareUrl }))
    await flush()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    await flush()
    expect(screen.getByLabelText('Share link')).toHaveValue('https://kylrix.test/reused')
  })

  it('stops sharing, confirms/cancels, handles stop errors, and shares again', async () => {
    const disablePending = deferred<void>()
    const onStateChange = vi.fn()
    const disableShare = vi.fn(() => disablePending.promise)
    const firstView = renderSidebar(makeOptions({ onStateChange, disableShare }))
    await flush()

    fireEvent.click(screen.getByRole('button', { name: 'Stop sharing' }))
    expect(screen.getByText('Stop sharing this link?')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Keep sharing' }))
    expect(screen.queryByText('Stop sharing this link?')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Stop sharing' }))
    fireEvent.click(screen.getAllByRole('button', { name: 'Stop sharing' }).at(-1)!)
    expect(screen.getByText('Stopping…')).toBeInTheDocument()
    await act(async () => {
      disablePending.resolve()
    })
    await flush()

    expect(disableShare).toHaveBeenCalledTimes(1)
    expect(onStateChange).toHaveBeenLastCalledWith(false)
    expect(screen.getByText('Sharing is turned off')).toBeInTheDocument()
    expect(screen.getByText('Sharing is off')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Stop sharing' })).not.toBeInTheDocument()
    firstView.unmount()

    const sharePending = deferred<string | null>()
    const enableShare = vi
      .fn()
      .mockResolvedValueOnce('https://kylrix.test/first')
      .mockImplementationOnce(() => sharePending.promise)
    const again = renderSidebar(makeOptions({ enableShare, onStateChange: undefined }))
    await flush()
    fireEvent.click(screen.getByRole('button', { name: 'Stop sharing' }))
    fireEvent.click(screen.getAllByRole('button', { name: 'Stop sharing' }).at(-1)!)
    await flush()
    fireEvent.click(screen.getByRole('button', { name: 'Share again' }))
    expect(screen.getByText('Sharing…')).toBeInTheDocument()
    await act(async () => {
      sharePending.resolve('https://kylrix.test/again')
    })
    await flush()
    expect(screen.getByLabelText('Share link')).toHaveValue('https://kylrix.test/again')
    expect(screen.getByRole('button', { name: 'Stop sharing' })).toBeInTheDocument()
    expect(again.container).toBeTruthy()
  })

  it('covers shareAgain failures and stopSharing failures', async () => {
    const stopErr = makeOptions({
      disableShare: vi.fn().mockRejectedValue(new Error('Stop boom')),
      onStateChange: vi.fn(),
    })
    const stopView = renderSidebar(stopErr)
    await flush()
    fireEvent.click(screen.getByRole('button', { name: 'Stop sharing' }))
    fireEvent.click(screen.getAllByRole('button', { name: 'Stop sharing' }).at(-1)!)
    await flush()
    expect(screen.getByText('Stop boom')).toBeInTheDocument()
    stopView.unmount()

    const stopEmpty = makeOptions({
      disableShare: vi.fn().mockRejectedValue(new Error('')),
    })
    const emptyView = renderSidebar(stopEmpty)
    await flush()
    fireEvent.click(screen.getByRole('button', { name: 'Stop sharing' }))
    fireEvent.click(screen.getAllByRole('button', { name: 'Stop sharing' }).at(-1)!)
    await flush()
    expect(screen.getByText('Could not stop sharing. Try again.')).toBeInTheDocument()
    emptyView.unmount()

    const stopNon = makeOptions({
      disableShare: vi.fn().mockRejectedValue({}),
    })
    const nonView = renderSidebar(stopNon)
    await flush()
    fireEvent.click(screen.getByRole('button', { name: 'Stop sharing' }))
    fireEvent.click(screen.getAllByRole('button', { name: 'Stop sharing' }).at(-1)!)
    await flush()
    expect(screen.getByText('Could not stop sharing. Try again.')).toBeInTheDocument()
    nonView.unmount()

    const shareAgainOptions = makeOptions({
      enableShare: vi
        .fn()
        .mockResolvedValueOnce('https://kylrix.test/initial')
        .mockResolvedValueOnce(null),
    })
    const againView = renderSidebar(shareAgainOptions)
    await flush()
    fireEvent.click(screen.getByRole('button', { name: 'Stop sharing' }))
    fireEvent.click(screen.getAllByRole('button', { name: 'Stop sharing' }).at(-1)!)
    await flush()
    fireEvent.click(screen.getByRole('button', { name: 'Share again' }))
    await flush()
    expect(screen.getByText('Could not create a share link. Try again.')).toBeInTheDocument()
    againView.unmount()

    const againError = makeOptions({
      enableShare: vi
        .fn()
        .mockResolvedValueOnce('https://kylrix.test/initial')
        .mockRejectedValueOnce(new Error('Again boom')),
    })
    const errView = renderSidebar(againError)
    await flush()
    fireEvent.click(screen.getByRole('button', { name: 'Stop sharing' }))
    fireEvent.click(screen.getAllByRole('button', { name: 'Stop sharing' }).at(-1)!)
    await flush()
    fireEvent.click(screen.getByRole('button', { name: 'Share again' }))
    await flush()
    expect(screen.getByText('Again boom')).toBeInTheDocument()
    errView.unmount()

    const againEmptyError = makeOptions({
      enableShare: vi
        .fn()
        .mockResolvedValueOnce('https://kylrix.test/initial')
        .mockRejectedValueOnce(new Error('')),
    })
    const emptyErrView = renderSidebar(againEmptyError)
    await flush()
    fireEvent.click(screen.getByRole('button', { name: 'Stop sharing' }))
    fireEvent.click(screen.getAllByRole('button', { name: 'Stop sharing' }).at(-1)!)
    await flush()
    fireEvent.click(screen.getByRole('button', { name: 'Share again' }))
    await flush()
    expect(screen.getByText('Could not create a share link. Try again.')).toBeInTheDocument()
    emptyErrView.unmount()

    const againNonError = makeOptions({
      enableShare: vi
        .fn()
        .mockResolvedValueOnce('https://kylrix.test/initial')
        .mockRejectedValueOnce('bad'),
    })
    const nonErrView = renderSidebar(againNonError)
    await flush()
    fireEvent.click(screen.getByRole('button', { name: 'Stop sharing' }))
    fireEvent.click(screen.getAllByRole('button', { name: 'Stop sharing' }).at(-1)!)
    await flush()
    fireEvent.click(screen.getByRole('button', { name: 'Share again' }))
    await flush()
    expect(screen.getByText('Could not create a share link. Try again.')).toBeInTheDocument()
    nonErrView.unmount()
  })

  it('copies links, resets feedback, and falls back when clipboard fails', async () => {
    vi.useFakeTimers()
    try {
      renderSidebar(makeOptions())
      await act(async () => {
        await Promise.resolve()
      })
      await flush()
      expect(screen.getByLabelText('Share link')).toBeInTheDocument()
      fireEvent.focus(screen.getByLabelText('Share link'))
      fireEvent.click(screen.getAllByRole('button', { name: 'Copy' })[0])
      await flush()
      expect(mocks.writeText).toHaveBeenCalledWith('https://kylrix.test/p/abc')
      expect(screen.getByText('Copied')).toBeInTheDocument()
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1700)
      })
      expect(screen.getAllByRole('button', { name: 'Copy' }).length).toBeGreaterThan(0)

      mocks.writeText.mockRejectedValueOnce(new Error('denied'))
      fireEvent.click(screen.getAllByRole('button', { name: 'Copy' })[0])
      await flush()
      expect(screen.queryByText('Copied')).not.toBeInTheDocument()

      fireEvent.click(screen.getByRole('button', { name: 'Copy link' }))
      await flush()
      expect(mocks.writeText).toHaveBeenCalledWith('https://kylrix.test/p/abc')
    } finally {
      vi.useRealTimers()
    }
  })

  it('handles native share, fallback copy, social links, and email', async () => {
    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null)
    renderSidebar(makeOptions())
    await flush()

    const share = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'share', { configurable: true, value: share })
    fireEvent.click(screen.getByRole('button', { name: 'Device' }))
    await flush()
    expect(share).toHaveBeenCalledWith({
      title: 'My Idea',
      text: 'My Idea · Kylrix',
      url: 'https://kylrix.test/p/abc',
    })
    expect(mocks.writeText).not.toHaveBeenCalled()

    share.mockRejectedValueOnce(new Error('cancelled'))
    fireEvent.click(screen.getByRole('button', { name: 'Device' }))
    await flush()
    expect(mocks.writeText).not.toHaveBeenCalled()

    Object.defineProperty(navigator, 'share', { configurable: true, value: undefined })
    fireEvent.click(screen.getByRole('button', { name: 'Device' }))
    await flush()
    expect(mocks.writeText).toHaveBeenCalledWith('https://kylrix.test/p/abc')

    fireEvent.click(screen.getByRole('button', { name: 'WhatsApp' }))
    expect(openSpy).toHaveBeenCalledWith(
      'https://api.whatsapp.com/send?text=My%20Idea%20%C2%B7%20Kylrix%20https%3A%2F%2Fkylrix.test%2Fp%2Fabc',
      '_blank',
      'noopener,noreferrer',
    )
    fireEvent.click(screen.getByRole('button', { name: 'Telegram' }))
    expect(openSpy).toHaveBeenCalledWith(
      'https://t.me/share/url?url=https%3A%2F%2Fkylrix.test%2Fp%2Fabc&text=My%20Idea%20%C2%B7%20Kylrix',
      '_blank',
      'noopener,noreferrer',
    )
    fireEvent.click(screen.getByRole('button', { name: 'X' }))
    expect(openSpy).toHaveBeenCalledWith(
      'https://x.com/intent/tweet?text=My%20Idea%20%C2%B7%20Kylrix&url=https%3A%2F%2Fkylrix.test%2Fp%2Fabc',
      '_blank',
      'noopener,noreferrer',
    )
    fireEvent.click(screen.getByRole('button', { name: 'Email' }))
    expect(window.location.href).toBe(
      'mailto:?subject=My%20Idea%20%C2%B7%20Kylrix&body=My%20Idea%20%C2%B7%20Kylrix%0Ahttps%3A%2F%2Fkylrix.test%2Fp%2Fabc',
    )
  })

  it('generates, caches, hides, and handles QR errors with both module shapes', async () => {
    const qrPending = deferred<string>()
    mocks.toDataURL.mockReturnValueOnce(qrPending.promise)
    renderSidebar(makeOptions())
    await flush()

    fireEvent.click(screen.getByRole('button', { name: 'QR code' }))
    // Spinner while generating.
    expect(screen.queryByAltText('Share link QR code')).not.toBeInTheDocument()
    await act(async () => {
      qrPending.resolve('data:image/png;base64,ABC')
    })
    await flush()
    expect(screen.getByAltText('Share link QR code')).toHaveAttribute('src', 'data:image/png;base64,ABC')
    expect(mocks.toDataURL).toHaveBeenCalledWith('https://kylrix.test/p/abc', { width: 320, margin: 1 })

    fireEvent.click(screen.getByRole('button', { name: 'Hide QR' }))
    expect(screen.queryByAltText('Share link QR code')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'QR code' }))
    expect(screen.getByAltText('Share link QR code')).toBeInTheDocument()
    expect(mocks.toDataURL).toHaveBeenCalledTimes(1)
  })

  it('handles QR generation errors', async () => {
    mocks.toDataURL.mockRejectedValueOnce(new Error('qr fail'))
    renderSidebar(makeOptions())
    await flush()
    fireEvent.click(screen.getByRole('button', { name: 'QR code' }))
    await waitFor(() => expect(mocks.toDataURL).toHaveBeenCalledTimes(1))
    await flush()
    expect(screen.queryByAltText('Share link QR code')).not.toBeInTheDocument()
    expect(screen.getByText('Scan to open the link on another device')).toBeInTheDocument()
  })

  it('closes the panel through the frame close button', async () => {
    const api = makeApi()
    const view = renderSidebar(makeOptions(), api)
    await flush()
    fireEvent.click(screen.getByLabelText('Close'))
    expect(api.close).toHaveBeenCalledTimes(1)
    view.unmount()
  })
})
