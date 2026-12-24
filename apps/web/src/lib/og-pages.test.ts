import { describe, expect, it } from 'vitest'
import { OG_PAGE_SLUGS, OG_PAGES  } from './og-pages'
import type {OgVisual} from './og-pages';

const VISUALS: OgVisual[] = [
  'idea',
  'goal',
  'event',
  'form',
  'flow',
  'code',
  'vault',
  'agent',
  'workspace',
  'settings',
  'tags',
  'trash',
  'plan',
  'docs',
  'sponsor',
  'legal',
  'auth',
  'profile',
  'search',
]

describe('OG_PAGES', () => {
  it('exposes slugs matching the page map in order', () => {
    expect(OG_PAGE_SLUGS).toEqual(Object.keys(OG_PAGES))
    expect(OG_PAGE_SLUGS.length).toBeGreaterThan(0)
  })

  it('defines complete, valid metadata for every page', () => {
    const paths = new Set<string>()
    for (const slug of OG_PAGE_SLUGS) {
      const page = OG_PAGES[slug]
      expect(page.title.trim(), slug).not.toBe('')
      expect(page.description.trim(), slug).not.toBe('')
      expect(page.ogTitle.trim(), slug).not.toBe('')
      expect(page.eyebrow.trim(), slug).not.toBe('')
      expect(page.headline.trim(), slug).not.toBe('')
      expect(page.blurb.trim(), slug).not.toBe('')
      expect(page.chips.length, slug).toBeGreaterThan(0)
      for (const chip of page.chips) expect(chip.trim(), slug).not.toBe('')
      expect(page.accent, slug).toHaveLength(2)
      for (const color of page.accent) expect(color, slug).toMatch(/^#[0-9a-f]{6}$/i)
      expect(VISUALS, slug).toContain(page.visual)
      expect(page.path, slug).toMatch(/^\//)
      expect(paths.has(page.path), `${slug} duplicate path ${page.path}`).toBe(false)
      paths.add(page.path)
    }
  })

  it('keeps admin metadata noindex and pricing copy current', () => {
    expect(OG_PAGES.admin.noindex).toBe(true)
    expect(OG_PAGES.pricing.chips.join(' ')).toContain('Pro $12/mo')
    expect(OG_PAGES.pricing.chips.join(' ')).toContain('Teams $60/mo')
    expect(OG_PAGES.pricing.description).not.toMatch(/\$10|\$50/)
  })
})
