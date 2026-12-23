// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'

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
  openChoice: vi.fn(),
  createToken: vi.fn(),
  writeText: vi.fn(),
}))

vi.mock('../sidebar/NativeSidebar', () => ({
  useSidebarPanel: (_open: boolean, config: NonNullable<typeof mocks.panelConfig>) => {
    mocks.panelConfig = config
  },
}))

vi.mock('./SidebarChoiceField', () => ({
  useSidebarChoice: () => mocks.openChoice,
  SidebarChoiceButton: ({ value, onClick }: { value: string; onClick: () => void }) => (
    <button type="button" onClick={onClick}>
      {value}
    </button>
  ),
}))

vi.mock('../../server/pats', () => ({
  createToken: mocks.createToken,
}))

import { CreateTokenSidebar } from './CreateTokenSidebar'

const renderPanel = (onCreated = vi.fn()) => {
  render(<CreateTokenSidebar open onClose={vi.fn()} onCreated={onCreated} />)
  const panel = mocks.panelConfig!
  const view = render(<>{panel.render(mocks.api)}</>)
  return { view, onCreated }
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.panelConfig = null
  mocks.createToken.mockResolvedValue({ token: 'kyl_pat_secret' })
  mocks.writeText.mockResolvedValue(undefined)
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: mocks.writeText },
  })
})

describe('CreateTokenSidebar', () => {
  it('validates form inputs, toggles scopes, and chooses expiry', () => {
    renderPanel()
    expect(mocks.panelConfig).toMatchObject({
      key: 'create-agent-token',
      width: 460,
      presentation: 'bottom',
      mobileHeight: 76,
    })
    const createButton = screen.getByRole('button', { name: 'Create key' })
    expect(createButton).toBeDisabled()
    expect(screen.getByText('10 selected')).toBeInTheDocument()

    const form = document.querySelector('form')!
    fireEvent.submit(form)
    expect(mocks.createToken).not.toHaveBeenCalled()

    const nameInput = screen.getByPlaceholderText('Claude Code on my laptop')
    fireEvent.change(nameInput, { target: { value: '  My key  ' } })
    expect(createButton).toBeEnabled()

    const readIdeas = screen.getByRole('button', { name: 'Read ideas' })
    expect(readIdeas).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(readIdeas)
    expect(readIdeas).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByText('9 selected')).toBeInTheDocument()
    fireEvent.click(readIdeas)

    fireEvent.click(screen.getByRole('button', { name: 'Never' }))
    expect(mocks.openChoice).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Token expiry',
        value: '0',
      }),
    )
    const config = mocks.openChoice.mock.calls.at(-1)![0] as {
      onSelect: (value: string) => void
    }
    act(() => config.onSelect('30'))
    expect(screen.getByRole('button', { name: '30 days' })).toBeInTheDocument()
    act(() => config.onSelect('unknown'))
    expect(screen.getByRole('button', { name: 'Never' })).toBeInTheDocument()

    for (const button of screen.getAllByRole('button', { pressed: true })) {
      fireEvent.click(button)
    }
    expect(screen.getByText('0 selected')).toBeInTheDocument()
    expect(createButton).toBeDisabled()
    fireEvent.submit(form)
    expect(mocks.createToken).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(mocks.api.close).toHaveBeenCalledTimes(2)
  })

  it('creates a token once under concurrent clicks and copies it', async () => {
    let resolveCreate!: (value: { token: string }) => void
    mocks.createToken.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveCreate = resolve
        }),
    )
    const onCreated = vi.fn().mockResolvedValue(undefined)
    renderPanel(onCreated)
    fireEvent.change(screen.getByPlaceholderText('Claude Code on my laptop'), {
      target: { value: '  My key  ' },
    })
    const form = document.querySelector('form')!
    act(() => {
      form.requestSubmit()
      form.requestSubmit()
    })
    expect(mocks.createToken).toHaveBeenCalledTimes(1)
    expect(mocks.createToken).toHaveBeenCalledWith({
      data: { name: 'My key', scopes: expect.any(Array), expiresInDays: 0 },
    })
    expect(screen.getByRole('button', { name: 'Creating…' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled()

    await act(async () => {
      resolveCreate({ token: 'kyl_pat_secret' })
      await Promise.resolve()
    })
    expect(onCreated).toHaveBeenCalledTimes(1)
    expect(screen.getByText('Agent key created')).toBeInTheDocument()
    expect(screen.getByText('kyl_pat_secret')).toBeInTheDocument()

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Copy key' }))
      await Promise.resolve()
    })
    expect(mocks.writeText).toHaveBeenCalledWith('kyl_pat_secret')
    expect(screen.getByRole('button', { name: 'Copied' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'I saved it' }))
    expect(mocks.api.close).toHaveBeenCalledTimes(1)
  })

  it('handles create errors and clipboard failures', async () => {
    mocks.createToken.mockRejectedValueOnce(new Error('rate limited'))
    renderPanel()
    fireEvent.change(screen.getByPlaceholderText('Claude Code on my laptop'), {
      target: { value: 'Key' },
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Create key' }))
      await Promise.resolve()
    })
    expect(screen.getByText('rate limited')).toBeInTheDocument()

    mocks.createToken.mockRejectedValueOnce('nope')
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Create key' }))
      await Promise.resolve()
    })
    expect(screen.getByText('Could not create the token')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Create key' })).toBeEnabled()

    mocks.createToken.mockResolvedValueOnce({ token: 'kyl_token' })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Create key' }))
      await Promise.resolve()
    })
    mocks.writeText.mockRejectedValueOnce(new Error('blocked'))
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Copy key' }))
      await Promise.resolve()
    })
    expect(screen.getByRole('button', { name: 'Copy key' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(mocks.api.close).toHaveBeenCalled()
  })
})
