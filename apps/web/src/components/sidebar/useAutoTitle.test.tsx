// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { TITLE_LIMITS, deriveAutoTitle, useAutoTitle } from './useAutoTitle'

describe('deriveAutoTitle', () => {
  it('returns an empty title for empty or markdown-only input', () => {
    expect(deriveAutoTitle('', 100)).toBe('')
    expect(deriveAutoTitle('   \n\n', 100)).toBe('')
    expect(deriveAutoTitle('# \n> \n- ', 100)).toBe('')
  })

  it('strips leading markdown markers and inline formatting', () => {
    expect(deriveAutoTitle('# **Hello** _world_ `code` ~~gone~~', 100)).toBe('Hello world code gone')
    expect(deriveAutoTitle('\n> Quote line\n- [x] Task item', 100)).toBe('Quote line')
    expect(deriveAutoTitle('1. Numbered item', 100)).toBe('Numbered item')
    expect(deriveAutoTitle('* Bullet item', 100)).toBe('Bullet item')
    expect(deriveAutoTitle('+ [ ] Open item', 100)).toBe('Open item')
  })

  it('caps words, characters, and very long words', () => {
    expect(deriveAutoTitle('one two three four five six seven eight nine', 200)).toBe(
      'one two three four five six seven eight',
    )
    expect(deriveAutoTitle('hello world too', 10)).toBe('hello')
    const longWord = 'a'.repeat(60)
    expect(deriveAutoTitle(longWord, 80)).toBe(longWord)
    expect(deriveAutoTitle(longWord, 5)).toBe('aaaaa')
    expect(deriveAutoTitle('abcdef', 0)).toBe('')
  })
})

describe('useAutoTitle', () => {
  it('tracks derived and manual titles', () => {
    const { result, rerender } = renderHook(
      ({ source, max }: { source: string; max: number }) => useAutoTitle(source, max),
      { initialProps: { source: '', max: 8 } },
    )
    expect(result.current).toMatchObject({ title: '', visible: false, isManual: false })
    expect(TITLE_LIMITS.idea).toBe(206)

    rerender({ source: '# Derived title', max: 8 })
    expect(result.current).toMatchObject({
      title: 'Derived',
      visible: true,
      isManual: false,
    })

    act(() => {
      result.current.setTitle('A manual title that is long')
    })
    expect(result.current).toMatchObject({
      title: 'A manual',
      visible: true,
      isManual: true,
    })

    act(() => {
      result.current.setTitle('')
    })
    expect(result.current).toMatchObject({ title: '', isManual: true, visible: true })

    act(() => {
      result.current.resetTitle()
    })
    expect(result.current).toMatchObject({ title: 'Derived', isManual: false })
  })
})
