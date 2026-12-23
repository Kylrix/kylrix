// @vitest-environment jsdom
import { act, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { LoginDrawerProvider, useLoginDrawer } from './LoginDrawerProvider'

let api: ReturnType<typeof useLoginDrawer>

function Consumer() {
  api = useLoginDrawer()
  return (
    <div>
      <span data-testid="state">{`${api.isOpen}:${api.options.email ?? ''}:${api.options.mode ?? ''}:${String(
        api.options.isAddAccount ?? '',
      )}`}</span>
      <button data-testid="open-plain" onClick={() => api.open()} />
      <button data-testid="open-valid" onClick={() => api.open({ email: 'a@b.c', mode: 'sign-in', isAddAccount: true })} />
      <button data-testid="open-add" onClick={() => api.open({ mode: 'add-account', isAddAccount: false })} />
      <button data-testid="open-unknown" onClick={() => api.open({ email: 42, mode: 'bogus', isAddAccount: 'yes' } as never)} />
      <button data-testid="open-unrelated" onClick={() => api.open({ other: true } as never)} />
      <button data-testid="open-null" onClick={() => api.open(null as never)} />
      <button data-testid="close" onClick={() => api.close()} />
    </div>
  )
}

describe('LoginDrawerProvider', () => {
  it('normalizes open options and toggles open state', () => {
    render(
      <LoginDrawerProvider>
        <Consumer />
      </LoginDrawerProvider>,
    )
    const state = screen.getByTestId('state')
    expect(state).toHaveTextContent('false:::')

    act(() => screen.getByTestId('open-plain').click())
    expect(state).toHaveTextContent('true:::')

    act(() => screen.getByTestId('close').click())
    expect(state).toHaveTextContent('false:::')

    act(() => screen.getByTestId('open-valid').click())
    expect(state).toHaveTextContent('true:a@b.c:sign-in:true')

    act(() => screen.getByTestId('open-add').click())
    expect(state).toHaveTextContent('true::add-account:')

    act(() => screen.getByTestId('open-unknown').click())
    expect(state).toHaveTextContent('true:::')

    act(() => screen.getByTestId('open-valid').click())
    act(() => screen.getByTestId('open-unrelated').click())
    expect(state).toHaveTextContent('true:::')

    act(() => screen.getByTestId('open-valid').click())
    act(() => screen.getByTestId('open-null').click())
    expect(state).toHaveTextContent('true:::')
  })

  it('throws when used outside the provider', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    try {
      expect(() => render(<Consumer />)).toThrow(
        'useLoginDrawer must be used inside LoginDrawerProvider',
      )
    } finally {
      spy.mockRestore()
    }
  })
})
