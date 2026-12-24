// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PublicVaultSecret, PublicVaultShareView } from '../../server/vault'
import type { NoteComment } from '../../server/comments'

const mocks = vi.hoisted(() => ({
  looksEncrypted: vi.fn((value: unknown) =>
    typeof value === 'string' && value.startsWith('enc:'),
  ),
  decodeDekFragment: vi.fn((key: string) => `dek:${key}`),
  decryptWithDek: vi.fn(async (value: string) => value.replace(/^enc:/, '')),
  writeText: vi.fn(),
  fetch: vi.fn(),
}))

vi.mock('../../lib/vault-crypto', () => ({
  looksEncrypted: mocks.looksEncrypted,
  decodeDekFragment: mocks.decodeDekFragment,
  decryptWithDek: mocks.decryptWithDek,
}))

vi.mock('../share/SharedPageShell', () => ({
  SharedPageShell: ({ signedIn, children }: { signedIn: boolean; children: React.ReactNode }) => (
    <div data-testid="shell" data-signed-in={String(signedIn)}>
      {children}
    </div>
  ),
  SharedUnavailable: ({
    title,
    description,
    icon,
  }: {
    title: string
    description: string
    icon: React.ReactNode
  }) => (
    <div data-testid="unavailable">
      {icon}
      <h1>{title}</h1>
      <p>{description}</p>
    </div>
  ),
}))

vi.mock('../share/SharedWorkspaceBar', () => ({
  SharedWorkspaceBar: ({ itemData }: { itemData?: Record<string, unknown> }) => (
    <div data-testid="workspace-bar">{JSON.stringify(itemData)}</div>
  ),
}))

vi.mock('../comments/ObjectComments', () => ({
  ObjectComments: (props: { targetId: string; signedIn: boolean }) => (
    <div data-testid="comments" data-target={props.targetId} data-signed-in={String(props.signedIn)} />
  ),
}))

vi.mock('../markdown/MarkdownContent', () => ({
  MarkdownContent: ({ content }: { content: string }) => <div data-testid="markdown">{content}</div>,
}))

import { PublicVaultView } from './PublicVaultView'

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

async function flush(times = 12) {
  for (let i = 0; i < times; i += 1) {
    await act(async () => {
      await Promise.resolve()
    })
  }
}

function makeSecret(overrides: Partial<PublicVaultSecret> = {}): PublicVaultSecret {
  return {
    id: 'secret-1',
    keyAad: null,
    itemType: 'login',
    name: 'My Login',
    username: null,
    password: null,
    url: null,
    notes: null,
    customFields: null,
    cardNumber: null,
    cardholderName: null,
    cardExpiry: null,
    cardCVV: null,
    cardPIN: null,
    updatedAt: '2026-01-02T00:00:00.000Z',
    ...overrides,
  }
}

function activeView(secret: PublicVaultSecret): PublicVaultShareView {
  return { state: 'active', secret }
}

const COMMENTS: NoteComment[] = []

beforeEach(() => {
  vi.resetAllMocks()
  mocks.looksEncrypted.mockImplementation(
    (value: unknown) => typeof value === 'string' && value.startsWith('enc:'),
  )
  mocks.decodeDekFragment.mockImplementation((key: string) => `dek:${key}`)
  mocks.decryptWithDek.mockImplementation(async (value: string) => value.replace(/^enc:/, ''))
  mocks.writeText.mockResolvedValue(undefined)
  mocks.fetch.mockResolvedValue({
    ok: true,
    json: async () => ({ ok: true, data: {} }),
  })
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: mocks.writeText },
  })
  vi.stubGlobal('fetch', mocks.fetch)
  window.history.replaceState(null, '', '/')
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('PublicVaultView', () => {
  it('renders suspended and unavailable states', () => {
    const suspended = render(
      <PublicVaultView
        view={{ state: 'suspended', suspendedAt: null, reportCount: 3, threshold: 3 }}
        signedIn={true}
        comments={COMMENTS}
      />,
    )
    expect(screen.getByText('This shared item was suspended')).toBeInTheDocument()
    expect(screen.getByTestId('shell')).toHaveAttribute('data-signed-in', 'true')
    suspended.unmount()

    render(<PublicVaultView view={{ state: 'unavailable' }} signedIn={false} comments={COMMENTS} />)
    expect(screen.getByText('This item is not public')).toBeInTheDocument()
    expect(screen.getByTestId('shell')).toHaveAttribute('data-signed-in', 'false')
  })

  it('renders active secrets without a key using encrypted, empty, and plain display name fallbacks', async () => {
    const encrypted = render(
      <PublicVaultView
        view={activeView(makeSecret({ name: 'enc:sealed', itemType: 'login' }))}
        signedIn={true}
        comments={COMMENTS}
      />,
    )
    expect(screen.getByRole('heading', { name: 'Shared item' })).toBeInTheDocument()
    expect(screen.getByText(/missing its unlock key/)).toBeInTheDocument()
    await flush()
    expect(screen.getByText('No saved fields were found for this item.')).toBeInTheDocument()
    expect(screen.getByText('Shared Secret')).toBeInTheDocument()
    expect(screen.getByTestId('workspace-bar').textContent).toContain('"id":"secret-1"')
    expect(screen.getByTestId('workspace-bar').textContent).not.toContain('"fields"')
    expect(screen.getByTestId('comments')).toHaveAttribute('data-target', 'secret-1')
    encrypted.unmount()

    const emptyName = render(
      <PublicVaultView
        view={activeView(makeSecret({ name: '', itemType: 'env' }))}
        signedIn={false}
        comments={COMMENTS}
      />,
    )
    expect(screen.getByRole('heading', { name: 'Shared item' })).toBeInTheDocument()
    expect(screen.getByText('Shared Environment')).toBeInTheDocument()
    await flush()
    expect(screen.queryByText('Custom fields')).not.toBeInTheDocument()
    expect(screen.queryByText('Environment variables')).not.toBeInTheDocument()
    emptyName.unmount()

    const plain = render(
      <PublicVaultView
        view={activeView(makeSecret({ name: 'Plain Secret', itemType: 'environment' }))}
        signedIn={true}
        comments={COMMENTS}
      />,
    )
    expect(screen.getByRole('heading', { name: 'Plain Secret' })).toBeInTheDocument()
    expect(screen.getByText('Shared Environment')).toBeInTheDocument()
    await flush()
    plain.unmount()

    // Keyed plain secret with an empty name falls back to "Shared item" with an S initial.
    window.history.replaceState(null, '', '/#empty-name')
    const emptyWithKey = render(
      <PublicVaultView
        view={activeView(makeSecret({ name: '', itemType: 'login' }))}
        signedIn={true}
        comments={COMMENTS}
      />,
    )
    expect(screen.getByRole('heading', { name: 'Shared item' })).toBeInTheDocument()
    expect(screen.getByText('S')).toBeInTheDocument()
    await flush()
    expect(screen.getByRole('heading', { name: 'Shared item' })).toBeInTheDocument()
    emptyWithKey.unmount()
    window.history.replaceState(null, '', '/')
  })

  it('decrypts with a fragment, handles hash changes, and ignores results after unmount', async () => {
    window.history.replaceState(null, '', '/#dek1')
    const pending = deferred<string | null>()
    mocks.decryptWithDek.mockReturnValueOnce(pending.promise as any)
    const secret = makeSecret({
      name: 'enc:name',
      keyAad: 'aad-1',
      updatedAt: 'invalid-date',
    })
    const { unmount } = render(
      <PublicVaultView view={activeView(secret)} signedIn={true} comments={COMMENTS} />,
    )
    expect(screen.getByText('Unlocking…')).toBeInTheDocument()
    expect(mocks.decodeDekFragment).toHaveBeenCalledWith('dek1')
    expect(mocks.decryptWithDek).toHaveBeenCalledWith('enc:name', 'dek:dek1', 'aad-1')
    await act(async () => {
      pending.resolve('Decoded Name')
    })
    await flush()
    expect(screen.getByRole('heading', { name: 'Decoded Name' })).toBeInTheDocument()
    expect(screen.queryByText('Unlocking…')).not.toBeInTheDocument()

    window.history.replaceState(null, '', '/#dek2')
    const next = deferred<string | null>()
    mocks.decryptWithDek.mockReturnValueOnce(next.promise as any)
    await act(async () => {
      window.dispatchEvent(new Event('hashchange'))
      await Promise.resolve()
    })
    expect(mocks.decryptWithDek).toHaveBeenLastCalledWith('enc:name', 'dek:dek2', 'aad-1')
    await act(async () => {
      next.resolve(null)
    })
    await flush()
    expect(screen.getByRole('heading', { name: 'Shared item' })).toBeInTheDocument()

    // Clearing the hash returns to the sealed state even after a keyed render.
    window.history.replaceState(null, '', '/')
    await act(async () => {
      window.dispatchEvent(new Event('hashchange'))
    })
    await flush()
    expect(screen.getByText(/missing its unlock key/)).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Shared item' })).toBeInTheDocument()
    unmount()

    // Cancellation after unmount skips state updates.
    window.history.replaceState(null, '', '/#late')
    const late = deferred<string | null>()
    mocks.decryptWithDek.mockReturnValueOnce(late.promise as any)
    const cancelled = render(
      <PublicVaultView view={activeView(makeSecret({ name: 'enc:late' }))} signedIn={true} comments={COMMENTS} />,
    )
    cancelled.unmount()
    await act(async () => {
      late.resolve('Too late')
    })
    await flush()
  })

  it('renders all secret fields, toggles visibility, links safe URLs, and copies fields', async () => {
    window.history.replaceState(null, '', '/#key')
    const secret = makeSecret({
      name: 'enc:Full Name',
      keyAad: 'aad-full',
      username: 'enc:alice',
      password: 'plain-password',
      url: 'enc:https://example.com/path?x=1',
      notes: 'enc:These are notes',
      customFields: 'enc:[{"label":"API_KEY","value":"abc123"}]',
      cardNumber: 'enc:4111111111111111',
      cardholderName: 'enc:Jane Doe',
      cardExpiry: 'enc:12/30',
      cardCVV: 'enc:123',
      cardPIN: 'enc:9999',
    })
    const { unmount } = render(
      <PublicVaultView view={activeView(secret)} signedIn={true} comments={COMMENTS} />,
    )
    await flush()
    expect(screen.getByRole('heading', { name: 'Full Name' })).toBeInTheDocument()
    expect(screen.getByText('alice')).toBeInTheDocument()
    expect(screen.getByTestId('workspace-bar').textContent).toContain('"label":"Username"')
    expect(screen.getByTestId('workspace-bar').textContent).toContain('"value":"alice"')

    const passwordRegion = screen.getByText('Password').closest('div.rounded-2xl') as HTMLElement
    expect(passwordRegion.textContent).not.toContain('plain-password')
    fireEvent.click(screen.getByRole('button', { name: 'Show Password' }))
    expect(screen.getByText('plain-password')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Hide Password' }))
    expect(screen.queryByText('plain-password')).not.toBeInTheDocument()

    const link = screen.getByRole('link', { name: /https:\/\/example.com\/path\?x=1/ })
    expect(link).toHaveAttribute('href', 'https://example.com/path?x=1')
    expect(screen.getByText('Jane Doe')).toBeInTheDocument()
    expect(screen.getByText('12/30')).toBeInTheDocument()
    expect(screen.getByTestId('markdown')).toHaveTextContent('These are notes')
    expect(screen.getByText('Custom fields')).toBeInTheDocument()
    expect(screen.getByText('API_KEY')).toBeInTheDocument()
    expect(screen.getByText('abc123')).toBeInTheDocument()

    // Copy success and timeout reset.
    vi.useFakeTimers()
    fireEvent.click(screen.getByRole('button', { name: 'Copy Username' }))
    await flush()
    expect(mocks.writeText).toHaveBeenCalledWith('alice')
    expect(screen.getByRole('button', { name: 'Copy Username' }).innerHTML).toContain('lucide-check')
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1500)
    })
    expect(screen.getByRole('button', { name: 'Copy Username' }).innerHTML).toContain('lucide-copy')

    // Copy failure leaves the button uncopied.
    mocks.writeText.mockRejectedValueOnce(new Error('nope'))
    fireEvent.click(screen.getByRole('button', { name: 'Copy Notes' }))
    await flush()
    expect(screen.getByRole('button', { name: 'Copy Notes' }).innerHTML).toContain('lucide-copy')
    vi.useRealTimers()

    // Every remaining secret field copy button is available.
    expect(screen.getByRole('button', { name: 'Copy Card number' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Copy CVV' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Copy PIN' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Copy Custom fields' })).toBeInTheDocument()
    unmount()
  })

  it('renders environment bundles, empty decrypted names, custom fields, and safe URL filtering', async () => {
    window.history.replaceState(null, '', '/#envkey')
    mocks.decryptWithDek.mockImplementation(async (value: string) => {
      if (value === 'enc:name') return ''
      return value.replace(/^enc:/, '')
    })
    const env = render(
      <PublicVaultView
        view={activeView(
          makeSecret({
            itemType: 'env',
            name: 'enc:name',
            customFields: 'enc:API_KEY=abc\nDB=url',
          }),
        )}
        signedIn={true}
        comments={COMMENTS}
      />,
    )
    await flush()
    expect(screen.getByText('Shared Environment')).toBeInTheDocument()
    expect(screen.getByText('Environment variables')).toBeInTheDocument()
    expect(screen.getByText('API_KEY')).toBeInTheDocument()
    expect(screen.getByText('abc')).toBeInTheDocument()
    expect(screen.getByText('DB')).toBeInTheDocument()
    expect(screen.getByText('url')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Copy Variable names only' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Copy Environment variables' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Copy Environment variables' }))
    await flush()
    expect(mocks.writeText).toHaveBeenCalledWith('API_KEY=abc\nDB=url')
    env.unmount()

    // Plain custom fields on a non-env item use the custom-fields label.
    mocks.decryptWithDek.mockImplementation(async (value: string) => value.replace(/^enc:/, ''))
    const custom = render(
      <PublicVaultView
        view={activeView(
          makeSecret({
            customFields: 'enc:API_KEY=abc',
          }),
        )}
        signedIn={true}
        comments={COMMENTS}
      />,
    )
    await flush()
    expect(screen.getByText('Custom fields')).toBeInTheDocument()
    expect(screen.queryByText('Environment variables')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Copy Custom fields' })).toBeInTheDocument()
    custom.unmount()

    const urls: Array<{ url: string; href: string | null }> = [
      { url: '   ', href: null },
      { url: 'javascript:alert(1)', href: null },
      { url: '//evil.example', href: null },
      { url: 'https://invalid', href: 'https://invalid/' },
      { url: 'example.com', href: 'https://example.com/' },
      { url: 'http://[::1', href: null },
      { url: 'https://', href: null },
    ]
    for (const caseItem of urls) {
      window.history.replaceState(null, '', '/#u')
      mocks.decryptWithDek.mockImplementation(async (value: string) => {
        if (value === 'enc:url') return caseItem.url
        return value.replace(/^enc:/, '')
      })
      const rendered = render(
        <PublicVaultView
          view={activeView(
            makeSecret({
              name: 'Link Item',
              url: 'enc:url',
            }),
          )}
          signedIn={true}
          comments={COMMENTS}
        />,
      )
      await flush()
      const anchor = screen.queryByRole('link')
      if (caseItem.href) {
        expect(anchor).toHaveAttribute('href', caseItem.href)
      } else {
        expect(anchor).toBeNull()
      }
      rendered.unmount()
    }
    mocks.decryptWithDek.mockImplementation(async (value: string) => value.replace(/^enc:/, ''))
  })

  it('handles reports, close/cancel controls, success messages, and suspension', async () => {
    const { unmount } = render(
      <PublicVaultView view={activeView(makeSecret())} signedIn={true} comments={COMMENTS} />,
    )
    await flush()
    expect(screen.getByText('Something wrong with this shared item?')).toBeInTheDocument()

    // Open and close via header Close button.
    fireEvent.click(screen.getByRole('button', { name: 'Report' }))
    expect(screen.getByText('Report this shared item')).toBeInTheDocument()
    fireEvent.change(screen.getByRole('combobox'), {
      target: { value: 'Spam, scam, or phishing' },
    })
    fireEvent.change(screen.getByPlaceholderText('Tell us briefly what is wrong with this page.'), {
      target: { value: 'x'.repeat(600) },
    })
    expect(
      screen.getByPlaceholderText('Tell us briefly what is wrong with this page.'),
    ).toHaveValue('x'.repeat(500))
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(screen.queryByText('Report this shared item')).not.toBeInTheDocument()

    // Open and close via Cancel.
    fireEvent.click(screen.getByRole('button', { name: 'Report' }))
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByText('Report this shared item')).not.toBeInTheDocument()

    // Submit with pending state and normal success.
    fireEvent.click(screen.getByRole('button', { name: 'Report' }))
    fireEvent.change(screen.getByPlaceholderText('Tell us briefly what is wrong with this page.'), {
      target: { value: '  bad details  ' },
    })
    const pending = deferred<{ ok: boolean; json: () => Promise<unknown> }>()
    mocks.fetch.mockReturnValueOnce(pending.promise)
    fireEvent.click(screen.getByRole('button', { name: 'Submit report' }))
    expect(screen.getByRole('button', { name: 'Sending…' })).toBeDisabled()
    await act(async () => {
      pending.resolve({
        ok: true,
        json: async () => ({ ok: true, data: {} }),
      })
    })
    await flush()
    expect(mocks.fetch).toHaveBeenCalledWith('/api/v1/vault/public/secret-1/report', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        reason: 'Spam, scam, or phishing',
        details: 'bad details',
      }),
    })
    expect(
      screen.getByText('Thanks. Your report was received and will be reviewed.'),
    ).toBeInTheDocument()

    // Already reported message.
    fireEvent.click(screen.getByRole('button', { name: 'Report' }))
    fireEvent.change(screen.getByPlaceholderText('Tell us briefly what is wrong with this page.'), {
      target: { value: '' },
    })
    mocks.fetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ ok: true, data: { alreadyReported: true } }),
    })
    fireEvent.click(screen.getByRole('button', { name: 'Submit report' }))
    await flush()
    expect(
      screen.getByText('We already received a report from this device. Thank you.'),
    ).toBeInTheDocument()
    expect(mocks.fetch).toHaveBeenLastCalledWith(
      '/api/v1/vault/public/secret-1/report',
      expect.objectContaining({
        body: JSON.stringify({ reason: 'Spam, scam, or phishing', details: undefined }),
      }),
    )

    // Suspended response switches the page to the suspended state.
    fireEvent.click(screen.getByRole('button', { name: 'Report' }))
    mocks.fetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ ok: true, data: { suspended: true } }),
    })
    fireEvent.click(screen.getByRole('button', { name: 'Submit report' }))
    await flush()
    expect(screen.getByText('This shared item was suspended')).toBeInTheDocument()
    unmount()
  })

  it('reports network and API errors with all fallback messages', async () => {
    render(
      <PublicVaultView view={activeView(makeSecret())} signedIn={true} comments={COMMENTS} />,
    )
    await flush()
    fireEvent.click(screen.getByRole('button', { name: 'Report' }))

    mocks.fetch.mockRejectedValueOnce(new Error('offline'))
    fireEvent.click(screen.getByRole('button', { name: 'Submit report' }))
    await flush()
    expect(
      screen.getByText('Could not send report. Check your connection and try again.'),
    ).toBeInTheDocument()

    mocks.fetch.mockResolvedValueOnce({
      ok: false,
      json: async () => ({ ok: false, error: 'Plain error' }),
    })
    fireEvent.click(screen.getByRole('button', { name: 'Submit report' }))
    await flush()
    expect(screen.getByText('Plain error')).toBeInTheDocument()

    mocks.fetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ ok: false, error: { message: 'Object error' } }),
    })
    fireEvent.click(screen.getByRole('button', { name: 'Submit report' }))
    await flush()
    expect(screen.getByText('Object error')).toBeInTheDocument()

    mocks.fetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ ok: false, error: {} }),
    })
    fireEvent.click(screen.getByRole('button', { name: 'Submit report' }))
    await flush()
    expect(screen.getAllByText('Could not send report.').length).toBe(1)

    mocks.fetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ ok: false }),
    })
    fireEvent.click(screen.getByRole('button', { name: 'Submit report' }))
    await flush()
    expect(screen.getAllByText('Could not send report.').length).toBe(1)

    mocks.fetch.mockResolvedValueOnce({
      ok: false,
      json: async () => {
        throw new Error('bad json')
      },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Submit report' }))
    await flush()
    expect(screen.getAllByText('Could not send report.').length).toBe(1)

    // Successful response with a null payload still closes and thanks the reporter.
    mocks.fetch.mockResolvedValueOnce({
      ok: true,
      json: async () => null,
    })
    fireEvent.click(screen.getByRole('button', { name: 'Submit report' }))
    await flush()
    expect(
      screen.getByText('Thanks. Your report was received and will be reviewed.'),
    ).toBeInTheDocument()
  })
})

describe('PublicVaultView server module evaluation', () => {
  it('uses the effect fallback when window is unavailable at import time', async () => {
    vi.resetModules()
    vi.stubGlobal('window', undefined)
    try {
      const mod = await import('./PublicVaultView')
      expect(typeof mod.PublicVaultView).toBe('function')
    } finally {
      vi.unstubAllGlobals()
    }
  })
})
