import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  publicOrigin: vi.fn(() => 'https://kylrix.example'),
}))

vi.mock('./public-origin', () => ({
  publicOrigin: mocks.publicOrigin,
}))

import { robotsTxt, sitemapXml } from './seo'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.publicOrigin.mockReturnValue('https://kylrix.example')
})

const request = new Request('https://kylrix.example/robots.txt')

describe('robotsTxt', () => {
  it('builds allow/disallow rules, AI agent groups, scraper blocks, and sitemap URL', async () => {
    const response = robotsTxt(request)
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toBe('text/plain; charset=utf-8')
    expect(response.headers.get('cache-control')).toBe('public, max-age=86400')
    const body = await response.text()
    expect(mocks.publicOrigin).toHaveBeenCalledWith(request)
    expect(body).toContain('User-agent: *\n')
    expect(body).toContain('Allow: /\n')
    expect(body).toContain('Allow: /docs/*\n')
    expect(body).toContain('Allow: /.well-known/agent.json\n')
    expect(body).toContain('Disallow: /app/\n')
    expect(body).toContain('Disallow: /admin\n')
    expect(body).toContain('Disallow: /*?*ref=*\n')

    for (const agent of [
      'GPTBot',
      'ChatGPT-User',
      'ClaudeBot',
      'PerplexityBot',
      'Google-Extended',
      'Applebot-Extended',
    ]) {
      expect(body).toContain(`User-agent: ${agent}\n`)
    }
    const aiGroup = body.slice(body.indexOf('User-agent: GPTBot'))
    expect(aiGroup).toContain('Disallow: /vault/\n')
    expect(aiGroup).not.toContain('Disallow: /idea/')

    const scraperGroup = body.slice(body.indexOf('User-agent: Bytespider'))
    for (const agent of ['Bytespider', 'PetalBot', 'Scrapy', 'CCBot']) {
      expect(scraperGroup).toContain(`User-agent: ${agent}\n`)
    }
    expect(scraperGroup).toContain('Disallow: /\n')
    expect(body).toContain('Sitemap: https://kylrix.example/sitemap.xml\n')
  })
})

describe('sitemapXml', () => {
  it('lists public pages with metadata and cache headers', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-03-01T00:00:00.000Z'))
    const response = sitemapXml(request)
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toBe('application/xml; charset=utf-8')
    expect(response.headers.get('cache-control')).toBe('public, max-age=86400')
    const body = await response.text()
    expect(body.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n')).toBe(true)
    expect(body).toContain('<loc>https://kylrix.example</loc>')
    expect(body).toContain('<loc>https://kylrix.example/pricing</loc>')
    expect(body).toContain('<loc>https://kylrix.example/refund-policy</loc>')
    expect(body).toContain('<lastmod>2026-03-01T00:00:00.000Z</lastmod>')
    expect(body).toContain('<changefreq>daily</changefreq>')
    expect(body).toContain('<priority>0.3</priority>')
    expect(body.match(/<url>/g)).toHaveLength(6)
    expect(mocks.publicOrigin).toHaveBeenCalledWith(request)
    vi.useRealTimers()
  })
})
