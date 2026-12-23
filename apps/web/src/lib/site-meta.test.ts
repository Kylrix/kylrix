import { describe, expect, it, vi } from 'vitest'

vi.mock('./deployment-mode', () => ({
  configuredPublicOrigin: () => 'https://kylrix.tech',
}))

import {
  absoluteSiteUrl,
  ogImageUrl,
  pageHead,
  plainExcerpt,
  safePublicText,
  siteMetaImagePath,
  siteOrigin,
  staticPageHead,
} from './site-meta'

describe('site-meta', () => {
  it('builds origins, images and absolute urls', () => {
    expect(siteOrigin()).toBe('https://kylrix.tech')
    vi.stubGlobal('window', { location: { origin: 'https://app.example.test///' } })
    expect(siteOrigin()).toBe('https://app.example.test')
    vi.unstubAllGlobals()
    expect(siteMetaImagePath()).toBe('https://kylrix.tech/og-image-card.png')
    expect(absoluteSiteUrl('/docs')).toBe('https://kylrix.tech/docs')
    expect(absoluteSiteUrl('docs')).toBe('https://kylrix.tech/docs')
    expect(
      ogImageUrl({ kind: 'idea', id: 'x'.repeat(200), slug: 'hello', version: 'v'.repeat(100) }),
    ).toBe(`https://kylrix.tech/api/og?kind=idea&id=${'x'.repeat(128)}&slug=hello&v=${'v'.repeat(64)}`)
    expect(ogImageUrl({ kind: 'brand' })).toBe('https://kylrix.tech/api/og?kind=brand')
  })

  it('renders plain excerpts', () => {
    expect(plainExcerpt(null, 'fallback')).toBe('fallback')
    expect(plainExcerpt('```code```', 'fallback')).toBe('fallback')
    expect(
      plainExcerpt('# Title\n`inline` ![img](x) [link](y) **bold**', 'fallback'),
    ).toBe('Title inline img link bold')
    expect(plainExcerpt('a'.repeat(20), 'fallback', 10)).toBe('aaaaaaaaa…')
    expect(plainExcerpt('short', 'fallback')).toBe('short')
  })

  it('filters encrypted-looking public text', () => {
    expect(safePublicText(null)).toBe('')
    expect(safePublicText('   ')).toBe('')
    expect(safePublicText('aes-gcm:abc')).toBe('')
    expect(safePublicText('enc:abc')).toBe('')
    expect(safePublicText('U2FsdGVkX1abc')).toBe('')
    expect(safePublicText('id::secret')).toBe('')
    expect(safePublicText('[DECRYPTION_FAILED]')).toBe('')
    expect(safePublicText('{"ct":"abc"}')).toBe('')
    expect(safePublicText('{"iv":"abc"}')).toBe('')
    expect(safePublicText('{"ciphertext":"abc"}')).toBe('')
    expect(safePublicText('A'.repeat(30) + '==')).toBe('A'.repeat(30) + '==')
    const shortBase64 = btoa('a'.repeat(24))
    expect(safePublicText(shortBase64)).toBe(shortBase64)
    expect(safePublicText(btoa('a'.repeat(33)))).toBe('')
    const urlVariant = btoa('>'.repeat(33)).replace(/\+/g, '-').replace(/\//g, '_')
    expect(safePublicText(urlVariant)).toBe(urlVariant)
    expect(safePublicText('short')).toBe('short')
    expect(safePublicText('hello this is readable text for a public post')).toBe(
      'hello this is readable text for a public post',
    )
    expect(safePublicText(btoa('!!not printable!!\x00\x01\x02\x03\x04\x05\x06\x07\x08'))).toBe('')
    expect(safePublicText('A'.repeat(44))).toBe('')
    expect(safePublicText('hello world', 5)).toBe('hello')
  })

  it('builds page head metadata with default and explicit fields', () => {
    const head = pageHead({
      title: 'Title',
      description: 'Description',
      path: '/docs',
    })
    expect(head.links).toEqual([{ rel: 'canonical', href: 'https://kylrix.tech/docs' }])
    expect(head.meta).toContainEqual({ property: 'og:image', content: 'https://kylrix.tech/og-image-card.png' })
    expect(head.meta.some((entry) => entry.name === 'robots')).toBe(false)
    const noindex = pageHead({
      title: 'Hidden',
      description: 'Secret',
      path: 'hidden',
      image: 'https://example.test/og.png',
      imageAlt: 'Alt',
      type: 'article',
      noindex: true,
    })
    expect(noindex.meta).toContainEqual({ name: 'robots', content: 'noindex, nofollow, noarchive' })
    expect(noindex.meta).toContainEqual({ name: 'googlebot', content: 'noindex, nofollow' })
    expect(noindex.meta).toContainEqual({ property: 'og:type', content: 'article' })
    expect(noindex.meta).toContainEqual({ property: 'og:image:alt', content: 'Alt' })
  })

  it('builds static page head', () => {
    const head = staticPageHead('ideas')
    expect(head.meta).toContainEqual({ property: 'og:url', content: 'https://kylrix.tech/ideas' })
    expect(head.meta.some((entry) => entry.property === 'og:image' && entry.content.includes('slug=ideas'))).toBe(true)
    const override = staticPageHead('ideas', '/custom')
    expect(override.meta).toContainEqual({ property: 'og:url', content: 'https://kylrix.tech/custom' })
    const admin = staticPageHead('admin')
    expect(admin.meta).toContainEqual({ name: 'robots', content: 'noindex, nofollow, noarchive' })
  })
})
