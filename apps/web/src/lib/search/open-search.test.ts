// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { OPEN_SEARCH_EVENT, openSearch } from './open-search'

describe('openSearch', () => {
  it('dispatches query details with increasing nonces', () => {
    const listener = vi.fn()
    window.addEventListener(OPEN_SEARCH_EVENT, listener)
    openSearch('needle')
    openSearch()
    window.removeEventListener(OPEN_SEARCH_EVENT, listener)

    expect(listener).toHaveBeenCalledTimes(2)
    const first = listener.mock.calls[0][0] as CustomEvent
    const second = listener.mock.calls[1][0] as CustomEvent
    expect(first.detail).toEqual({ query: 'needle', nonce: 1 })
    expect(second.detail).toEqual({ query: '', nonce: 2 })
  })

  it('ignores openSearch outside a browser', () => {
    const listener = vi.fn()
    window.addEventListener(OPEN_SEARCH_EVENT, listener)
    vi.stubGlobal('window', undefined)
    try {
      expect(() => openSearch('noop')).not.toThrow()
    } finally {
      vi.unstubAllGlobals()
    }
    window.removeEventListener(OPEN_SEARCH_EVENT, listener)
    expect(listener).not.toHaveBeenCalled()
  })
})
