// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'
import type { UserSearchResult } from '../../server/user-search'

const mocks = vi.hoisted(() => ({
  panelConfig: null as null | {
    key: string
    width: number
    presentation: string
    mobileHeight: number
    onClose: () => void
    render: (api: { close: () => void }) => ReactNode
  },
  api: { close: vi.fn() },
  navigate: vi.fn(),
  resolveGiftRecipient: vi.fn(),
  searchProps: null as null | {
    value: string
    disabled: boolean
    onChange: (value: string) => void
    onSelect: (user: UserSearchResult) => void
  },
}))

vi.mock('../sidebar/NativeSidebar', () => ({
  useSidebarPanel: (_open: boolean, config: NonNullable<typeof mocks.panelConfig>) => {
    mocks.panelConfig = config
  },
}))

vi.mock('@tanstack/react-router', () => ({
  useNavigate: () => mocks.navigate,
}))

vi.mock('../common/IdentityAvatar', () => ({
  IdentityAvatar: ({ displayName }: { displayName: string }) => (
    <div data-testid="avatar">{displayName}</div>
  ),
}))

vi.mock('../common/LiveUserSearchInput', () => ({
  LiveUserSearchInput: (props: NonNullable<typeof mocks.searchProps>) => {
    mocks.searchProps = props
    return (
      <div>
        <input
          aria-label="recipient-search"
          value={props.value}
          disabled={props.disabled}
          onChange={(event) => props.onChange(event.target.value)}
        />
        <button
          type="button"
          onClick={() =>
            props.onSelect({ id: 'u2', name: 'Bob', username: 'bob', image: 'https://img' })
          }
        >
          pick-full
        </button>
        <button
          type="button"
          onClick={() => props.onSelect({ id: 'u3', name: '', username: '', image: null })}
        >
          pick-bare
        </button>
        <button
          type="button"
          onClick={() => props.onSelect({ id: 'u4', name: '', username: 'carol', image: null })}
        >
          pick-username
        </button>
      </div>
    )
  },
}))

vi.mock('../../server/billing', () => ({
  resolveGiftRecipient: mocks.resolveGiftRecipient,
}))

import { GiftProSidebar } from './GiftProSidebar'

const renderPanel = () => {
  render(<GiftProSidebar open onClose={vi.fn()} />)
  const panel = mocks.panelConfig!
  const view = render(<>{panel.render(mocks.api)}</>)
  return { view }
}

const form = () => document.querySelector('form')!
const submit = () => {
  const element = form() as HTMLFormElement
  act(() => {
    element.requestSubmit()
  })
}

const flush = async () => {
  await act(async () => {
    await Promise.resolve()
    await Promise.resolve()
    await Promise.resolve()
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.panelConfig = null
  mocks.searchProps = null
  mocks.navigate.mockResolvedValue(undefined)
  mocks.resolveGiftRecipient.mockResolvedValue({ ok: true, userId: 'resolved', name: 'Resolved Name' })
})

describe('GiftProSidebar', () => {
  it('renders the form, validates empty input, and closes', () => {
    renderPanel()
    expect(mocks.panelConfig).toMatchObject({
      key: 'gift-pro',
      width: 460,
      presentation: 'bottom',
      mobileHeight: 62,
    })
    expect(screen.getByText('One month of Kylrix Pro')).toBeInTheDocument()
    expect(screen.getByText('Pick the account')).toBeInTheDocument()
    expect(screen.getByText('Finish at checkout')).toBeInTheDocument()
    expect(screen.getByText('Pro turns on')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Continue to checkout/ })).toBeDisabled()

    submit()
    expect(screen.getByText('Choose a recipient first.')).toBeInTheDocument()
    expect(mocks.resolveGiftRecipient).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: /Continue to checkout/ })).toBeDisabled()

    const input = screen.getByLabelText('recipient-search')
    fireEvent.change(input, { target: { value: '   ' } })
    expect(screen.queryByText('Choose a recipient first.')).not.toBeInTheDocument()
    submit()
    expect(screen.getByText('Choose a recipient first.')).toBeInTheDocument()
    fireEvent.change(input, { target: { value: 'someone' } })
    expect(screen.queryByText('Choose a recipient first.')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Continue to checkout/ })).toBeEnabled()

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(mocks.api.close).toHaveBeenCalledTimes(2)
  })

  it('submits a selected recipient once and handles checkout failures', async () => {
    let resolveNavigate!: () => void
    mocks.navigate.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          resolveNavigate = resolve
        }),
    )
    renderPanel()
    fireEvent.click(screen.getByRole('button', { name: 'pick-full' }))
    expect(screen.getByLabelText('recipient-search')).toHaveValue('@bob')
    expect(screen.getByTestId('avatar')).toHaveTextContent('Bob')
    expect(screen.getByText('@bob')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Continue to checkout/ })).toBeEnabled()

    const element = form() as HTMLFormElement
    act(() => {
      element.requestSubmit()
      element.requestSubmit()
    })
    expect(mocks.navigate).toHaveBeenCalledTimes(1)
    expect(mocks.navigate).toHaveBeenCalledWith({
      to: '/billing/checkout',
      search: {
        planId: 'PRO_MONTH',
        months: '1',
        giftRecipientId: 'u2',
        giftRecipientName: 'Bob',
      },
    })
    expect(screen.getByRole('button', { name: /Opening checkout…/ })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled()
    expect(screen.getByLabelText('recipient-search')).toBeDisabled()

    await act(async () => {
      resolveNavigate()
      await Promise.resolve()
    })
    expect(mocks.api.close).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: /Continue to checkout/ })).toBeEnabled()
    expect(screen.getByLabelText('recipient-search')).toBeEnabled()

    mocks.navigate.mockRejectedValueOnce(new Error('failed'))
    submit()
    await flush()
    expect(
      screen.getByText('Could not open checkout for that recipient. Please try again.'),
    ).toBeInTheDocument()
  })

  it('uses fallback recipient names and clears the selected recipient', async () => {
    renderPanel()
    fireEvent.click(screen.getByRole('button', { name: 'pick-username' }))
    expect(screen.getByText('@carol')).toBeInTheDocument()
    submit()
    await flush()
    expect(mocks.navigate).toHaveBeenLastCalledWith({
      to: '/billing/checkout',
      search: {
        planId: 'PRO_MONTH',
        months: '1',
        giftRecipientId: 'u4',
        giftRecipientName: '@carol',
      },
    })

    fireEvent.click(screen.getByRole('button', { name: 'pick-bare' }))
    expect(screen.getByText('u3')).toBeInTheDocument()
    submit()
    await flush()
    expect(mocks.navigate).toHaveBeenLastCalledWith({
      to: '/billing/checkout',
      search: {
        planId: 'PRO_MONTH',
        months: '1',
        giftRecipientId: 'u3',
        giftRecipientName: 'u3',
      },
    })

    fireEvent.click(screen.getByRole('button', { name: 'Clear selected recipient' }))
    expect(screen.queryByText('Account selected — continue to checkout when ready.')).toBeNull
    expect(screen.getByLabelText('recipient-search')).toHaveValue('')
    expect(screen.getByRole('button', { name: /Continue to checkout/ })).toBeDisabled()
  })

  it('resolves typed recipients and handles result and network errors', async () => {
    let resolveLookup!: (value: { ok: boolean }) => void
    mocks.resolveGiftRecipient
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveLookup = resolve
          }),
      )
      .mockResolvedValueOnce({ ok: true, userId: 'resolved', name: 'Resolved Name' })
      .mockRejectedValueOnce(new Error('offline'))

    renderPanel()
    const input = screen.getByLabelText('recipient-search')
    fireEvent.change(input, { target: { value: '  needle  ' } })
    const element = form() as HTMLFormElement
    act(() => {
      element.requestSubmit()
      element.requestSubmit()
    })
    expect(mocks.resolveGiftRecipient).toHaveBeenCalledTimes(1)
    expect(mocks.resolveGiftRecipient).toHaveBeenCalledWith({ data: { query: 'needle' } })
    expect(screen.getByRole('button', { name: /Checking recipient…/ })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled()

    resolveLookup({ ok: false, error: 'No such user' })
    await flush()
    expect(screen.getByText('No such user')).toBeInTheDocument()
    expect(mocks.navigate).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: /Continue to checkout/ })).toBeEnabled()

    fireEvent.click(screen.getByRole('button', { name: /Continue to checkout/ }))
    await flush()
    expect(mocks.navigate).toHaveBeenCalledWith({
      to: '/billing/checkout',
      search: {
        planId: 'PRO_MONTH',
        months: '1',
        giftRecipientId: 'resolved',
        giftRecipientName: 'Resolved Name',
      },
    })
    expect(mocks.api.close).toHaveBeenCalledTimes(1)

    submit()
    await flush()
    expect(screen.getByText('Could not find that recipient. Please try again.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Continue to checkout/ })).toBeEnabled()
  })
})
