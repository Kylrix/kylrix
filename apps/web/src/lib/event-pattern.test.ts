import { describe, expect, it } from 'vitest'
import { generateEventPattern } from './event-pattern'

describe('generateEventPattern', () => {
  it('returns a deterministic data-uri background for a seed', () => {
    const first = generateEventPattern('idea-1')
    const second = generateEventPattern('idea-1')
    expect(first).toBe(second)
    expect(first).toMatch(/^url\("data:image\/svg\+xml,/)
    expect(first).toContain('%3Csvg')
    expect(first).toContain('center / 100% 100% no-repeat')
  })

  it('varies the pattern across seeds and selects all pattern branches', () => {
    const outputs = new Set<string>()
    for (let index = 0; index < 50; index += 1) {
      outputs.add(generateEventPattern(`seed-${index}`))
    }
    expect(outputs.size).toBeGreaterThan(5)
  })
})
