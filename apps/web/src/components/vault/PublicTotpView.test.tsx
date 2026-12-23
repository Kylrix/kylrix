// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  consumeTotpTempShare: vi.fn(),
  decodeDekFragment: vi.fn((fragment: string) => ({ fragment })),
  decryptWithDek: vi.fn(),
  looksEncrypted: vi.fn((value: string | null | undefined) =>
    typeof value === 'string' && value.startsWith('enc:'),
  ),
  generateTotp: vi.fn(),
  secondsRemaining: vi.fn(),
  shellProps: [] as Array<Record<string, unknown>>,
  unavailableProps: [] as Array<Record<string, unknown>>,
  workspaceBarProps: [] as Array<Record<string, unknown>>,
  commentProps: [] as Array<Record<string, unknown>>,
  writeText: vi.fn(),
}))

vi.mock('lucide-react', () => {
  const icon = (name: string) => (props: { size?: number }) => (
    <span data-icon={name} data-size={props.size} />
  )
  return {
    Check: icon('check'),
    Clock: icon('clock'),
    Copy: icon('copy'),
    Globe: icon('globe'),
    Shield: icon('shield'),
    ShieldCheck: icon('shield-check'),
  }
})

vi.mock('../comments/ObjectComments', () => ({
  ObjectComments: (props: Record<string, unknown>) => {
    mocks.commentProps.push(props)
    return <div data-testid="comments" />
  },
}))

vi.mock('../share/SharedPageShell', () => ({
  SharedPageShell: (props: { signedIn: boolean; children: React.ReactNode }) => {
    mocks.shellProps.push({ signedIn: props.signedIn })
    return <div data-testid="shell">{props.children}</div>
  },
  SharedUnavailable: (props: {
    icon: React.ReactNode
    title: string
    description: string
  }) => {
    mocks.unavailableProps.push(props)
    return (
      <div data-testid="unavailable">
        <h1 data-testid="unavailable-title">{props.title}</h1>
        <p data-testid="unavailable-description">{props.description}</p>
        {props.icon}
      </div>
    )
  },
}))

vi.mock('../share/SharedWorkspaceBar', () => ({
  SharedWorkspaceBar: (props: Record<string, unknown>) => {
    mocks.workspaceBarProps.push(props)
    return <div data-testid="workspace-bar" />
  },
}))

vi.mock('../../server/vault', () => ({
  consumeTotpTempShare: mocks.consumeTotpTempShare,
}))

vi.mock('../../lib/vault-crypto', () => ({
  decodeDekFragment: mocks.decodeDekFragment,
  decryptWithDek: mocks.decryptWithDek,
  looksEncrypted: mocks.looksEncrypted,
}))

vi.mock('../../lib/totp', () => ({
  generateTotp: mocks.generateTotp,
  secondsRemaining: mocks.secondsRemaining,
}))

import { PublicTotpView } from './PublicTotpView'
import type { NoteComment } from '../../server/comments'
import type { PublicTotpSecret } from '../../server/vault'

const NOW = Date.UTC(2026, 0, 1)
const TEMP_WINDOW = 90_000

const secret = (overrides: Record<string, unknown> = {}): PublicTotpSecret =>
  ({
    id: 'totp-1',
    keyAad: null,
    account: 'account@example.com',
    encryptedSecret: 'PLAINSEED',
    issuer: 'GitHub',
    accountName: 'alice@example.com',
    url: null,
    algorithm: 'SHA256',
    digits: 6,
    period: 30,
    ...overrides,
  }) as PublicTotpSecret

const textEncoding = (text: string) =>
  Array.from(new TextEncoder().encode(text))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')

const hexToken = (value: string) => textEncoding(value).padEnd(64, '0').slice(0, 64)

const flush = async (ticks = 8) => {
  await act(async () => {
    for (let index = 0; index < ticks; index += 1) await Promise.resolve()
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

const renderView = (props: {
  secret?: PublicTotpSecret | null
  keySegments?: string[]
  signedIn?: boolean
  comments?: NoteComment[]
}) =>
  render(
    <PublicTotpView
      secret={props.secret === undefined ? null : props.secret}
      keySegments={props.keySegments}
      signedIn={props.signedIn ?? true}
      comments={props.comments ?? []}
    />,
  )

beforeEach(() => {
  vi.clearAllMocks()
  mocks.shellProps.length = 0
  mocks.unavailableProps.length = 0
  mocks.workspaceBarProps.length = 0
  mocks.commentProps.length = 0
  mocks.consumeTotpTempShare.mockReset()
  mocks.decodeDekFragment.mockReset().mockImplementation((fragment: string) => ({ fragment }))
  mocks.decryptWithDek.mockReset().mockImplementation(async (value: string) =>
    value.startsWith('enc:') ? value.slice(4) : value,
  )
  mocks.looksEncrypted
    .mockReset()
    .mockImplementation(
      (value: string | null | undefined) =>
        typeof value === 'string' && value.startsWith('enc:'),
    )
  mocks.generateTotp.mockReset().mockReturnValue('123456')
  mocks.secondsRemaining.mockReset().mockReturnValue(15)
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: mocks.writeText },
  })
  mocks.writeText.mockReset().mockResolvedValue(undefined)
  window.history.replaceState(null, '', '/')
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('PublicTotpView', () => {
  it('renders a plaintext shared authenticator, refreshes codes, and copies', async () => {
    const comments = [
      { id: 'c1', authorName: 'Alice', body: 'Hello' },
    ] as unknown as NoteComment[]
    const view = renderView({ secret: secret(), signedIn: true, comments })
    await flush()

    expect(mocks.shellProps.at(-1)).toEqual({ signedIn: true })
    expect(mocks.generateTotp).toHaveBeenCalledWith('PLAINSEED', {
      digits: 6,
      step: 30,
      algorithm: 'SHA256',
    })
    expect(screen.getByRole('heading', { name: 'GitHub' })).toBeInTheDocument()
    expect(screen.getByText('alice@example.com')).toBeInTheDocument()
    expect(screen.getByText('Shared authenticator')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /123 456/ })).toBeInTheDocument()
    expect(screen.getByText('15')).toBeInTheDocument()
    expect(screen.getByText('New code in 15s')).toBeInTheDocument()
    expect(screen.getByText('Refreshes automatically')).toBeInTheDocument()
    const circles = view.container.querySelectorAll('circle')
    expect(circles[1]!.getAttribute('style')).toContain('var(--ob-primary)')
    expect(mocks.workspaceBarProps.at(-1)).toMatchObject({
      objectType: 'smart code',
      signedIn: true,
      itemData: {
        id: 'totp-1',
        title: 'GitHub',
        type: 'totp',
        fields: [{ label: 'Account', value: 'alice@example.com' }],
      },
    })
    expect(mocks.commentProps.at(-1)).toEqual({
      targetType: 'totp',
      targetId: 'totp-1',
      signedIn: true,
      comments,
    })

    fireEvent.click(screen.getByRole('button', { name: /123 456/ }))
    await flush()
    expect(mocks.writeText).toHaveBeenCalledWith('123456')
    expect(view.container.querySelector('[data-icon="check"]')).toBeTruthy()

    mocks.secondsRemaining.mockReturnValue(4)
    await act(async () => {
      vi.advanceTimersByTime(1000)
    })
    expect(screen.getByText('New code in 4s')).toBeInTheDocument()
    expect(view.container.querySelectorAll('circle')[1]!.getAttribute('style')).toContain(
      'var(--ob-danger)',
    )
    expect(view.container.querySelector('[data-icon="check"]')).toBeTruthy()
    await act(async () => {
      vi.advanceTimersByTime(500)
    })
    expect(view.container.querySelector('[data-icon="copy"]')).toBeTruthy()

    mocks.writeText.mockRejectedValueOnce(new Error('denied'))
    fireEvent.click(screen.getByRole('button', { name: /123 456/ }))
    await flush()
    expect(view.container.querySelector('[data-icon="copy"]')).toBeTruthy()
    view.unmount()
  })

  it('handles missing secrets, encrypted fields, hash keys, and title fallbacks', async () => {
    const missing = renderView({ secret: null, signedIn: false })
    expect(screen.getByTestId('unavailable-title')).toHaveTextContent(
      'This authenticator is not public',
    )
    expect(screen.getByTestId('unavailable-description')).toHaveTextContent(
      'The link may be expired, or the owner turned sharing off.',
    )
    expect(mocks.shellProps.at(-1)).toEqual({ signedIn: false })
    expect(screen.queryByTestId('comments')).not.toBeInTheDocument()
    missing.unmount()

    const encryptedSecret = secret({
      keyAad: null,
      encryptedSecret: 'enc:secret',
      issuer: 'enc:issuer',
      accountName: 'enc:acct',
      account: 'Account Fallback',
      algorithm: 'SHA1',
      digits: 8,
      period: 60,
    })
    const encrypted = renderView({ secret: encryptedSecret })
    await flush()
    expect(
      screen.getByText('This link is missing its unlock key. Ask the owner for a fresh share link.'),
    ).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Account Fallback' })).toBeInTheDocument()
    expect(mocks.workspaceBarProps.at(-1)?.itemData).toMatchObject({
      fields: undefined,
    })
    expect(mocks.decryptWithDek).not.toHaveBeenCalled()

    await act(async () => {
      window.location.hash = '#mykey'
      window.dispatchEvent(new HashChangeEvent('hashchange'))
      await Promise.resolve()
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(mocks.decodeDekFragment).toHaveBeenCalledWith('mykey')
    expect(mocks.decryptWithDek).toHaveBeenCalledWith('enc:secret', { fragment: 'mykey' }, undefined)
    expect(mocks.generateTotp).toHaveBeenCalledWith('secret', {
      digits: 8,
      step: 60,
      algorithm: 'SHA1',
    })
    expect(screen.getByRole('heading', { name: 'issuer' })).toBeInTheDocument()
    expect(screen.getByText('acct')).toBeInTheDocument()

    await act(async () => {
      window.location.hash = ''
      window.dispatchEvent(new HashChangeEvent('hashchange'))
      await Promise.resolve()
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(
      screen.getByText('This link is missing its unlock key. Ask the owner for a fresh share link.'),
    ).toBeInTheDocument()
    encrypted.unmount()

    const issuerOnly = renderView({
      secret: secret({
        encryptedSecret: 'plainseed',
        issuer: 'enc:issuer',
        accountName: 'plainacct',
        account: 'Account Title',
      }),
    })
    await flush()
    expect(screen.getByRole('heading', { name: 'Account Title' })).toBeInTheDocument()
    expect(
      screen.getByText('This link is missing its unlock key. Ask the owner for a fresh share link.'),
    ).toBeInTheDocument()
    issuerOnly.unmount()

    const accountOnly = renderView({
      secret: secret({
        encryptedSecret: 'plainseed',
        issuer: null,
        accountName: 'enc:acct',
        account: 'Name Title',
      }),
    })
    await flush()
    expect(screen.getByRole('heading', { name: 'Name Title' })).toBeInTheDocument()
    expect(
      screen.getByText('This link is missing its unlock key. Ask the owner for a fresh share link.'),
    ).toBeInTheDocument()
    accountOnly.unmount()
  })

  it('uses account fallbacks, default periods, and handles a missing code', async () => {
    const fallback = renderView({
      secret: secret({
        encryptedSecret: '',
        issuer: null,
        account: '',
        accountName: null,
        digits: undefined,
        period: undefined,
        algorithm: undefined,
      }),
    })
    await flush()
    expect(screen.getByRole('heading', { name: 'Authenticator' })).toBeInTheDocument()
    expect(screen.queryByText('alice@example.com')).not.toBeInTheDocument()
    expect(mocks.generateTotp).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: '--- ---' })).toBeInTheDocument()
    expect(mocks.workspaceBarProps.at(-1)?.itemData).toMatchObject({
      type: 'totp',
      fields: undefined,
    })
    fireEvent.click(screen.getByRole('button', { name: '--- ---' }))
    await flush()
    expect(mocks.writeText).not.toHaveBeenCalled()
    expect(mocks.secondsRemaining).toHaveBeenCalledWith(30, NOW)
    fallback.unmount()

    const accountTitle = renderView({
      secret: secret({
        encryptedSecret: 'plainseed',
        issuer: null,
        account: '',
        accountName: 'Only Account',
        digits: 6,
        period: 30,
        algorithm: 'SHA1',
      }),
      keySegments: ['not-temp'],
    })
    await flush()
    expect(screen.getByRole('heading', { name: 'Only Account' })).toBeInTheDocument()
    expect(screen.getAllByText('Only Account').length).toBeGreaterThan(1)
    accountTitle.unmount()

    window.history.replaceState(null, '', '#initial-key')
    const initialKey = renderView({
      secret: secret({ issuer: 'GitHub' }),
    })
    await flush()
    expect(mocks.decodeDekFragment).toHaveBeenCalledWith('initial-key')
    expect(screen.getByRole('heading', { name: 'GitHub' })).toBeInTheDocument()
    initialKey.unmount()
  })

  it('loads full and default temporary share parameters, caches tokens, and expires', async () => {
    const fullToken = hexToken('full-temp')
    const fullSecret = 'TEMPSEED'
    const start = NOW - 1000
    window.history.replaceState(null, '', '#frag-full')
    mocks.consumeTotpTempShare.mockResolvedValueOnce({ ciphertext: 'cipher-full' })
    mocks.decryptWithDek.mockResolvedValueOnce(
      JSON.stringify({ seed: fullSecret, start, digits: 8, step: 60, algo: 'SHA256' }),
    )
    mocks.generateTotp.mockReturnValueOnce('654321')
    const full = renderView({
      keySegments: ['temp', fullToken],
      signedIn: true,
    })
    expect(screen.getByTestId('unavailable-title')).toHaveTextContent('Loading temporary code')
    await flush()

    expect(mocks.consumeTotpTempShare).toHaveBeenCalledWith({ data: { token: fullToken } })
    expect(mocks.decodeDekFragment).toHaveBeenCalledWith('frag-full')
    expect(mocks.decryptWithDek).toHaveBeenCalledWith('cipher-full', { fragment: 'frag-full' })
    expect(screen.getByRole('heading', { name: 'Temporary code' })).toBeInTheDocument()
    expect(screen.getAllByText('Temporary code').length).toBe(2)
    expect(screen.getByRole('button', { name: /654 321/ })).toBeInTheDocument()
    expect(screen.getByText('This link expires in 89s')).toBeInTheDocument()
    expect(screen.getByText('Temporary access')).toBeInTheDocument()
    expect(screen.getByText('Temporary link')).toBeInTheDocument()
    expect(screen.queryByTestId('comments')).not.toBeInTheDocument()
    expect(mocks.workspaceBarProps.at(-1)).toMatchObject({
      objectType: 'smart code',
      itemData: { title: 'Temporary code', type: 'temporary', fields: undefined },
    })
    expect(mocks.generateTotp).toHaveBeenCalledWith(fullSecret, {
      digits: 8,
      step: 60,
      algorithm: 'SHA256',
    })

    await act(async () => {
      vi.advanceTimersByTime(1000)
    })
    expect(screen.getByText('This link expires in 88s')).toBeInTheDocument()

    full.unmount()
    const cached = renderView({
      keySegments: ['temp', fullToken],
      signedIn: false,
    })
    await flush()
    expect(mocks.consumeTotpTempShare).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('heading', { name: 'Temporary code' })).toBeInTheDocument()

    await act(async () => {
      vi.advanceTimersByTime(TEMP_WINDOW)
    })
    expect(screen.getByTestId('unavailable-title')).toHaveTextContent(
      'This code link has expired',
    )
    expect(screen.getByTestId('unavailable-description')).toHaveTextContent(
      'Temporary links only work for 90 seconds. Ask the owner for a new one.',
    )
    cached.unmount()

    const defaultToken = hexToken('default-temp')
    window.history.replaceState(null, '', '#frag-default')
    mocks.consumeTotpTempShare.mockResolvedValueOnce({ ciphertext: 'cipher-default' })
    mocks.decryptWithDek.mockResolvedValueOnce(
      JSON.stringify({ seed: 'DEFAULTSEED', start: Date.now() }),
    )
    mocks.generateTotp.mockReturnValue('111222')
    const defaults = renderView({ keySegments: ['temp', defaultToken], signedIn: false })
    await flush()
    expect(mocks.generateTotp).toHaveBeenLastCalledWith('DEFAULTSEED', {
      digits: 6,
      step: 30,
      algorithm: 'SHA1',
    })
    expect(screen.getByText('This link expires in 90s')).toBeInTheDocument()
    expect(mocks.shellProps.at(-1)).toEqual({ signedIn: false })
    defaults.unmount()
  })

  it('handles temporary links that fail validation and cancels pending loads', async () => {
    const pending = createDeferred<{ ciphertext: string }>()
    const pendingToken = hexToken('pending-temp')
    window.history.replaceState(null, '', '#frag-pending')
    mocks.consumeTotpTempShare.mockReturnValueOnce(pending.promise)
    const loading = renderView({
      keySegments: ['temp', pendingToken],
      signedIn: true,
    })
    expect(screen.getByTestId('unavailable-title')).toHaveTextContent('Loading temporary code')
    loading.unmount()
    await act(async () => {
      pending.resolve({ ciphertext: 'late' })
      await Promise.resolve()
      await Promise.resolve()
    })

    const expiredToken = hexToken('expired-temp')
    window.history.replaceState(null, '', '#frag-expired')
    mocks.consumeTotpTempShare.mockResolvedValueOnce({ ciphertext: 'cipher-expired' })
    mocks.decryptWithDek.mockResolvedValueOnce(
      JSON.stringify({ seed: 'EXPIRED', start: NOW - TEMP_WINDOW - 1 }),
    )
    const expired = renderView({ keySegments: ['temp', expiredToken], signedIn: true })
    await flush()
    expect(screen.getByTestId('unavailable-title')).toHaveTextContent(
      'This code link has expired',
    )
    expired.unmount()

    const boundaryToken = hexToken('boundary-temp')
    window.history.replaceState(null, '', '#frag-boundary')
    mocks.consumeTotpTempShare.mockResolvedValueOnce({ ciphertext: 'cipher-boundary' })
    mocks.decryptWithDek.mockResolvedValueOnce(
      JSON.stringify({ seed: 'BOUNDARY', start: NOW - TEMP_WINDOW }),
    )
    const boundary = renderView({ keySegments: ['temp', boundaryToken], signedIn: true })
    await flush()
    expect(screen.getByTestId('unavailable-title')).toHaveTextContent(
      'This code link has expired',
    )
    boundary.unmount()

    window.history.replaceState(null, '', '/')
    mocks.consumeTotpTempShare.mockClear()
    const invalidToken = renderView({ keySegments: ['temp', 'short'], signedIn: true })
    await flush()
    expect(mocks.consumeTotpTempShare).not.toHaveBeenCalled()
    expect(screen.getByTestId('unavailable-title')).toHaveTextContent(
      'This code link has expired',
    )
    invalidToken.unmount()

    const onlyTemp = renderView({ keySegments: ['temp'], signedIn: true })
    await flush()
    expect(mocks.consumeTotpTempShare).not.toHaveBeenCalled()
    onlyTemp.unmount()

    const missingToken = hexToken('missing-token')
    window.history.replaceState(null, '', '/')
    const missing = renderView({ keySegments: ['temp', missingToken], signedIn: true })
    await flush()
    expect(mocks.consumeTotpTempShare).not.toHaveBeenCalled()
    missing.unmount()

    const cases: Array<{
      label: string
      hash: string
      consume?: { value?: unknown; reject?: Error }
      decrypt?: { value?: unknown; reject?: Error }
    }> = [
      {
        label: 'share-missing',
        hash: '#fragment',
        consume: { value: null },
      },
      {
        label: 'decrypt-null',
        hash: '#fragment',
        consume: { value: { ciphertext: 'cipher' } },
        decrypt: { value: null },
      },
      {
        label: 'invalid-json',
        hash: '#fragment',
        consume: { value: { ciphertext: 'cipher' } },
        decrypt: { value: 'not-json' },
      },
      {
        label: 'consume-reject',
        hash: '#fragment',
        consume: { reject: new Error('offline') },
      },
      {
        label: 'seed-missing',
        hash: '#fragment',
        consume: { value: { ciphertext: 'cipher' } },
        decrypt: { value: JSON.stringify({ seed: '', start: NOW }) },
      },
      {
        label: 'seed-type',
        hash: '#fragment',
        consume: { value: { ciphertext: 'cipher' } },
        decrypt: { value: JSON.stringify({ seed: 42, start: NOW }) },
      },
      {
        label: 'start-type',
        hash: '#fragment',
        consume: { value: { ciphertext: 'cipher' } },
        decrypt: { value: JSON.stringify({ seed: 's', start: 'later' }) },
      },
      {
        label: 'start-zero',
        hash: '#fragment',
        consume: { value: { ciphertext: 'cipher' } },
        decrypt: { value: JSON.stringify({ seed: 's', start: 0 }) },
      },
    ]

    for (const entry of cases) {
      window.history.replaceState(null, '', entry.hash)
      if (entry.consume?.reject) {
        mocks.consumeTotpTempShare.mockRejectedValueOnce(entry.consume.reject)
      } else {
        mocks.consumeTotpTempShare.mockResolvedValueOnce(entry.consume?.value)
      }
      if (entry.decrypt?.reject) {
        mocks.decryptWithDek.mockRejectedValueOnce(entry.decrypt.reject)
      } else if (entry.decrypt) {
        mocks.decryptWithDek.mockResolvedValueOnce(entry.decrypt.value)
      }
      const token = hexToken(entry.label)
      const view = renderView({ keySegments: ['temp', token], signedIn: true })
      await flush()
      expect(screen.getByTestId('unavailable-title')).toHaveTextContent(
        'This code link has expired',
      )
      view.unmount()
    }
  })

  it('cancels unlock updates when unmounted and tolerates failed decrypts', async () => {
    const pending = createDeferred<string | null>()
    window.history.replaceState(null, '', '#cancel-key')
    mocks.decryptWithDek.mockReturnValueOnce(pending.promise)
    const view = renderView({
      secret: secret({
        encryptedSecret: 'enc:secret',
        issuer: 'Plain Issuer',
        accountName: 'Plain Account',
      }),
    })
    expect(screen.getByRole('heading', { name: 'account@example.com' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '--- ---' })).toBeInTheDocument()
    await flush()
    view.unmount()
    await act(async () => {
      pending.resolve('decrypted-secret')
      await Promise.resolve()
      await Promise.resolve()
    })

    window.history.replaceState(null, '', '#bad-key')
    mocks.decryptWithDek.mockResolvedValueOnce(null)
    const failed = renderView({
      secret: secret({
        encryptedSecret: 'enc:secret',
        issuer: null,
        account: 'Failed Decrypt',
      }),
    })
    await flush()
    expect(screen.getByRole('heading', { name: 'Failed Decrypt' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '--- ---' })).toBeInTheDocument()
    failed.unmount()
  })

  it('selects useEffect when rendered without a window', async () => {
    vi.resetModules()
    vi.stubGlobal('window', undefined)
    const mod = await import('./PublicTotpView')
    expect(mod.PublicTotpView).toBeTypeOf('function')
    vi.unstubAllGlobals()
  })
})
