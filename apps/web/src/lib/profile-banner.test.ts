import { describe, expect, it } from 'vitest'
import {
  DEFAULT_PROFILE_BANNER,
  PROFILE_BANNER_PRESETS,
  bannerBackground,
  formatProfileBannerCode,
  normalizeHexColor,
  parseProfileBannerCode,
  sameProfileBanner,
  sanitizeProfileBanner,
} from './profile-banner'

describe('normalizeHexColor', () => {
  it('normalizes short and long hex colors and rejects invalid input', () => {
    expect(normalizeHexColor('#abc')).toBe('#AABBCC')
    expect(normalizeHexColor('abcdef')).toBe('#ABCDEF')
    expect(normalizeHexColor('  #123456  ')).toBe('#123456')
    expect(normalizeHexColor('')).toBeNull()
    expect(normalizeHexColor(null)).toBeNull()
    expect(normalizeHexColor('#ab')).toBeNull()
    expect(normalizeHexColor('#zzzzzz')).toBeNull()
  })
})

describe('sanitizeProfileBanner', () => {
  it('sanitizes valid banner objects and rejects invalid ones', () => {
    expect(sanitizeProfileBanner(null)).toBeNull()
    expect(sanitizeProfileBanner([])).toBeNull()
    expect(sanitizeProfileBanner({ mode: 'split' })).toBeNull()
    expect(sanitizeProfileBanner({ mode: 'other', from: '#fff' })).toBeNull()
    expect(
      sanitizeProfileBanner({ mode: 'gradient', from: '#abc', to: 'zzz', angle: '999.4' }),
    ).toEqual({ mode: 'split', from: '#AABBCC', to: '#AABBCC', angle: 360 })
    expect(sanitizeProfileBanner({ mode: 'solid', from: '#000', angle: -10 })).toEqual({
      mode: 'solid',
      from: '#000000',
      to: '#000000',
      angle: 0,
    })
    expect(sanitizeProfileBanner({ mode: 'split', from: '#000', angle: 'nope' })).toEqual({
      mode: 'split',
      from: '#000000',
      to: '#000000',
      angle: 135,
    })
    expect(sanitizeProfileBanner({ mode: 'split', from: '#000' })).toEqual({
      mode: 'split',
      from: '#000000',
      to: '#000000',
      angle: 135,
    })
  })
})

describe('parseProfileBannerCode', () => {
  it('parses solid and split codes with angles and directions', () => {
    expect(parseProfileBannerCode(null)).toBeNull()
    expect(parseProfileBannerCode('')).toBeNull()
    expect(parseProfileBannerCode('not-a-code')).toBeNull()
    expect(parseProfileBannerCode('#abc')).toEqual({
      mode: 'solid',
      from: '#AABBCC',
      to: '#AABBCC',
      angle: 135,
    })
    expect(parseProfileBannerCode('split(45deg, #000, #fff)')).toEqual({
      mode: 'split',
      from: '#000000',
      to: '#FFFFFF',
      angle: 45,
    })
    expect(parseProfileBannerCode('linear-gradient(to right, #111, #222)')).toEqual({
      mode: 'split',
      from: '#111111',
      to: '#222222',
      angle: 90,
    })
    expect(parseProfileBannerCode('split(#000, #fff)')).toEqual({
      mode: 'split',
      from: '#000000',
      to: '#FFFFFF',
      angle: 180,
    })
    expect(parseProfileBannerCode('split(1deg)')).toBeNull()
    expect(parseProfileBannerCode('split(1deg, #000)')).toBeNull()
    expect(parseProfileBannerCode('split(1deg, bad, bad)')).toBeNull()
  })
})

describe('sameProfileBanner', () => {
  it('compares normalized values', () => {
    expect(sameProfileBanner(null, undefined)).toBe(true)
    expect(sameProfileBanner(DEFAULT_PROFILE_BANNER, null)).toBe(true)
    expect(sameProfileBanner(DEFAULT_PROFILE_BANNER, PROFILE_BANNER_PRESETS[1].style)).toBe(false)
    expect(sameProfileBanner(DEFAULT_PROFILE_BANNER, { ...DEFAULT_PROFILE_BANNER })).toBe(true)
  })
})

describe('bannerBackground and formatProfileBannerCode', () => {
  it('renders solid and split backgrounds and codes', () => {
    expect(bannerBackground({ mode: 'solid', from: '#111111', to: '#222222', angle: 90 })).toBe(
      '#111111',
    )
    const split = bannerBackground(DEFAULT_PROFILE_BANNER)
    expect(split).toContain('data:image/svg+xml')
    expect(split).toContain('polygon')
    expect(bannerBackground(null)).toContain('data:image/svg+xml')
    expect(bannerBackground({ mode: 'split', from: '#000', to: '#fff', angle: 0 })).toContain(
      'data:image/svg+xml',
    )
    expect(bannerBackground({ mode: 'split', from: '#000', to: '#fff', angle: 90 })).toContain(
      'data:image/svg+xml',
    )
    expect(bannerBackground({ mode: 'split', from: '#000', to: '#fff', angle: 70 })).toContain(
      'data:image/svg+xml',
    )
    expect(bannerBackground({ mode: 'split', from: '#000', to: '#fff', angle: 20 })).toContain(
      'data:image/svg+xml',
    )
    expect(formatProfileBannerCode({ mode: 'solid', from: '#111', to: '#222', angle: 90 })).toBe(
      '#111',
    )
    expect(formatProfileBannerCode(DEFAULT_PROFILE_BANNER)).toBe(
      'split(135deg, #6366F1, #4F46E5)',
    )
  })
})
