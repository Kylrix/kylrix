// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'

const mocks = vi.hoisted(() => ({
  authProps: null as null | Record<string, unknown>,
}))

vi.mock('@tanstack/react-router', () => ({
  Link: ({
    to,
    onClick,
    children,
  }: {
    to: string
    onClick?: () => void
    children: ReactNode
  }) => (
    <a
      href={to}
      onClick={(event) => {
        event.preventDefault()
        onClick?.()
      }}
    >
      {children}
    </a>
  ),
}))

vi.mock('./AuthForm', () => ({
  AuthForm: (props: Record<string, unknown>) => {
    mocks.authProps = props
    return (
      <div data-testid="auth-form">
        <button onClick={() => (props.onStepChange as (step: string) => void)('email')}>to-email</button>
        <button onClick={() => (props.onStepChange as (step: string) => void)('otp')}>to-otp</button>
      </div>
    )
  },
}))

import { LoginPanel } from './LoginPanel'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.authProps = null
})

describe('LoginPanel', () => {
  it('renders drawer mode with close and link handlers', () => {
    const onClose = vi.fn()
    const onSuccess = vi.fn()
    render(
      <LoginPanel
        onClose={onClose}
        onSuccess={onSuccess}
        initialEmail="me@example.com"
        isAddAccount={true}
      />,
    )
    expect(screen.getByRole('heading', { name: 'Add another account' })).toBeInTheDocument()
    expect(mocks.authProps).toMatchObject({
      step: 'initial',
      initialEmail: 'me@example.com',
      isAddAccount: true,
      onSuccess,
    })
    expect(screen.queryByRole('button', { name: 'Back' })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(onClose).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByRole('link', { name: 'Plans & Pricing' }))
    fireEvent.click(screen.getByRole('link', { name: 'Terms of Service' }))
    fireEvent.click(screen.getByRole('link', { name: 'Privacy Policy' }))
    expect(onClose).toHaveBeenCalledTimes(4)
  })

  it('renders inline mode without close button and steps back through email', () => {
    const onClose = vi.fn()
    render(<LoginPanel inline={true} onClose={onClose} />)
    expect(screen.getByRole('heading', { name: 'Continue to Kylrix' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Close' })).not.toBeInTheDocument()

    fireEvent.click(screen.getByText('to-email'))
    expect(mocks.authProps?.step).toBe('email')
    const back = screen.getByRole('button', { name: 'Back' })
    fireEvent.click(back)
    expect(mocks.authProps?.step).toBe('initial')

    fireEvent.click(screen.getByText('to-otp'))
    expect(mocks.authProps?.step).toBe('otp')
    expect(screen.getByRole('button', { name: 'Back' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    expect(mocks.authProps?.step).toBe('email')

    fireEvent.click(screen.getByRole('link', { name: 'Plans & Pricing' }))
    expect(onClose).not.toHaveBeenCalled()
  })

  it('updates step state via act and hides close in inline mode', () => {
    render(<LoginPanel inline={true} />)
    act(() => {
      ;(mocks.authProps!.onStepChange as (step: string) => void)('otp')
    })
    expect(mocks.authProps?.step).toBe('otp')
  })
})
