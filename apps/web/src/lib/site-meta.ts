import { configuredPublicOrigin } from './deployment-mode'
import { OG_PAGES } from './og-pages'
import type { OgPageKey } from './og-pages'

export function siteOrigin(): string {
  if (typeof window !== 'undefined') {
    return window.location.origin.replace(/\/+$/, '')
  }
  return configuredPublicOrigin()
}

export function siteMetaImagePath(): string {
  return `${siteOrigin()}/og-image-card.png`
}

export function formMetaImagePath(): string {
  return `${siteOrigin()}/og-image-form.png`
}

export type OgImageKind =
  | 'brand'
  | 'page'
  | 'idea'
  | 'article'
  | 'goal'
  | 'form'
  | 'flow'
  | 'event'
  | 'code'
  | 'vault'
  | 'profile'
  | 'workspace'
  | 'workspace-invite'
  | 'coupon'
  | 'agent-session'
  | 'agent-message'

export function ogImageUrl(input: {
  kind: OgImageKind
  id?: string
  slug?: string
  version?: string | null
}): string {
  const params = new URLSearchParams()
  params.set('kind', input.kind)
  if (input.id) params.set('id', input.id.slice(0, 128))
  if (input.slug) params.set('slug', input.slug)
  if (input.version) params.set('v', input.version.slice(0, 64))
  return `${siteOrigin()}/api/og?${params.toString()}`
}

export function absoluteSiteUrl(path: string): string {
  const normalized = path.startsWith('/') ? path : `/${path}`
  return `${siteOrigin()}${normalized}`
}

export function plainExcerpt(input: string | null | undefined, fallback: string, max = 180): string {
  const cleaned = (input ?? '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[#>*_~|-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (!cleaned) return fallback
  if (cleaned.length <= max) return cleaned
  return `${cleaned.slice(0, max - 1).trimEnd()}…`
}

function looksEncryptedPublicText(value: string): boolean {
  const trimmed = value.trim()
  const lower = trimmed.toLowerCase()
  if (
    lower.startsWith('aes-gcm:') ||
    lower.startsWith('enc:') ||
    lower.startsWith('u2fsdgvkx1') ||
    trimmed.includes('::') ||
    trimmed.startsWith('[DECRYPTION_') ||
    (trimmed.startsWith('{') &&
      (trimmed.includes('"iv"') || trimmed.includes('"ct"') || trimmed.includes('"ciphertext"')))
  ) {
    return true
  }
  if (trimmed.length < 32) return false
  if (!/^[A-Za-z0-9+/_-]+={0,2}$/.test(trimmed)) return false
  const normalized = trimmed.replace(/-/g, '+').replace(/_/g, '/')
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4)
  try {
    const decoded = atob(padded)
    if (decoded.length < 24) return false
    let nonPrintable = 0
    for (let index = 0; index < decoded.length; index += 1) {
      const code = decoded.charCodeAt(index)
      if (code < 32 || code > 126) nonPrintable += 1
    }
    if (nonPrintable >= 2 && nonPrintable / decoded.length >= 0.2) return true
  } catch {
    // not valid base64
  }
  return trimmed.length >= 44 && /^[A-Za-z0-9+/]+={0,2}$/.test(trimmed)
}

export function safePublicText(value: string | null | undefined, max = 96): string {
  if (!value) return ''
  const trimmed = value.trim()
  if (!trimmed) return ''
  if (looksEncryptedPublicText(trimmed)) return ''
  return trimmed.slice(0, max)
}

export type PageHeadInput = {
  title: string
  description: string
  path: string
  image?: string
  imageAlt?: string
  type?: 'website' | 'article' | 'profile'
  noindex?: boolean
}

export function pageHead(input: PageHeadInput) {
  const url = absoluteSiteUrl(input.path)
  const image = input.image ?? siteMetaImagePath()
  const imageAlt = input.imageAlt ?? input.title
  return {
    meta: [
      { title: input.title },
      { name: 'description', content: input.description },
      ...(input.noindex
        ? [
            { name: 'robots', content: 'noindex, nofollow, noarchive' },
            { name: 'googlebot', content: 'noindex, nofollow' },
          ]
        : []),
      { property: 'og:type', content: input.type ?? 'website' },
      { property: 'og:site_name', content: 'Kylrix' },
      { property: 'og:title', content: input.title },
      { property: 'og:description', content: input.description },
      { property: 'og:url', content: url },
      { property: 'og:image', content: image },
      { property: 'og:image:type', content: 'image/png' },
      { property: 'og:image:width', content: '1200' },
      { property: 'og:image:height', content: '630' },
      { property: 'og:image:alt', content: imageAlt },
      { name: 'twitter:card', content: 'summary_large_image' },
      { name: 'twitter:title', content: input.title },
      { name: 'twitter:description', content: input.description },
      { name: 'twitter:image', content: image },
      { name: 'twitter:image:alt', content: imageAlt },
    ],
    links: [{ rel: 'canonical', href: url }],
  }
}

export function staticPageHead(command: OgPageKey, pathOverride?: string) {
  const page = OG_PAGES[command]
  return pageHead({
    title: page.title,
    description: page.description,
    path: pathOverride ?? page.path,
    image: ogImageUrl({ kind: 'page', slug: command }),
    imageAlt: page.ogTitle,
    noindex: 'noindex' in page ? page.noindex : undefined,
  })
}
