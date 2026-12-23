// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  open: vi.fn(),
}))

vi.mock('./LoginDrawerProvider', () => ({
  useLoginDrawer: () => ({ open: mocks.open }),
}))

import { SignInButton } from './SignInButton'

beforeEach(() => {
  vi.clearAllMocks()
})

describe('SignInButton', () => {
  it('opens the login drawer with default styling and label', () => {
    render(<SignInButton />)
    const button = screen.getByRole('button', { name: 'Sign in' })
    expect(button.className).toContain('rounded-xl')
    fireEvent.click(button)
    expect(mocks.open).toHaveBeenCalledTimes(1)
  })

  it('supports a custom label and class name', () => {
    render(<SignInButton label="Log in" className="custom" />)
    const button = screen.getByRole('button', { name: 'Log in' })
    expect(button.className).toBe('custom')
  })
})
