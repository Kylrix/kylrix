// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { TITLE_LIMITS, deriveAutoTitle, useAutoTitle } from './useAutoTitle'

describe('deriveAutoTitle', () => {
  it('derives titles from markdown and collapses whitespace', () => {
    expect(deriveAutoTitle('', 50)).toBe('')
    expect(deriveAutoTitle('\n   \n', 50)).toBe('')
    expect(deriveAutoTitle('# **Bold** title\n\nMore text', 50)).toBe('Bold title')
    expect(deriveAutoTitle('> quoted   heading', 50)).toBe('quoted heading')
    expect(deriveAutoTitle('- [x] done item', 50)).toBe('done item')
    expect(deriveAutoTitle('1. numbered item', 50)).toBe('numbered item')
    expect(deriveAutoTitle('~~struck~~ `code` text', 50)).toBe('struck code text')
  })

  it('limits titles by word count, character budget, and maximum length', () => {
    expect(deriveAutoTitle('one two three four five six seven eight nine ten', 200)).toBe(
      'one two three four five six seven eight',
    )
    expect(deriveAutoTitle(`short ${'w'.repeat(50)}`, 200)).toBe('short')
    expect(deriveAutoTitle('x'.repeat(80), 20)).toBe('x'.repeat(20))
    expect(deriveAutoTitle('a b c', 3)).toBe('a b')
    expect(deriveAutoTitle('a b c d e f g h i', 200)).toBe('a b c d e f g h')
  })

  it('exposes per-kind title limits', () => {
    expect(TITLE_LIMITS.idea).toBe(206)
    expect(TITLE_LIMITS.agent).toBe(120)
    expect(TITLE_LIMITS.totp).toBe(120)
    expect(TITLE_LIMITS.vault).toBe(200)
  })
})

describe('useAutoTitle', () => {
  it('tracks derived titles, manual edits, visibility, and resets', () => {
    const { result, rerender } = renderHook(
      ({ source, maxLength }) => useAutoTitle(source, maxLength),
      { initialProps: { source: '', maxLength: 20 } },
    )
    expect(result.current.title).toBe('')
    expect(result.current.visible).toBe(false)
    expect(result.current.isManual).toBe(false)

    act(() => result.current.setTitle('  Manual title that is too long  '))
    expect(result.current.title).toBe('  Manual title that ')
    expect(result.current.visible).toBe(true)
    expect(result.current.isManual).toBe(true)

    act(() => result.current.resetTitle())
    expect(result.current.title).toBe('')
    expect(result.current.visible).toBe(false)
    expect(result.current.isManual).toBe(false)

    rerender({ source: '# Derived title', maxLength: 20 })
    expect(result.current.title).toBe('Derived title')
    expect(result.current.visible).toBe(true)
    expect(result.current.isManual).toBe(false)
  })
})
