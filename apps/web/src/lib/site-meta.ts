import { configuredPublicOrigin } from './deployment-mode'

export function siteOrigin(): string {
  if (typeof window !== 'undefined') {
    return window.location.origin.replace(/\/+$/, '')
  }
  return configuredPublicOrigin()
}

export function siteMetaImagePath(): string {
  return `${siteOrigin()}/og-image-card.png`
}
