import { Marked, Renderer } from 'marked'
import type { Tokens } from 'marked'

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function isSafeUrl(raw: string, allowDataImage = false): string | null {
  const trimmed = raw.trim()
  if (!trimmed) return null
  // eslint-disable-next-line no-control-regex -- strip control characters before URL scheme validation
  const probe = trimmed.replace(/[\u0000-\u001f\u007f]/g, '')
  const scheme = probe.match(/^([a-z][a-z0-9+.-]*):/i)?.[1]?.toLowerCase()
  if (!scheme) return trimmed
  if (scheme === 'http' || scheme === 'https' || scheme === 'mailto' || scheme === 'tel' || scheme === 'voice') {
    return trimmed
  }
  if (allowDataImage && scheme === 'data' && /^data:image\/(?:png|jpe?g|gif|webp|avif);/i.test(probe)) {
    return trimmed
  }
  return null
}

class SafeRenderer extends Renderer {
  constructor() {
    super()
    // marked copies enumerable own properties from a renderer instance, so
    // prototype methods would be dropped. Keep unbound so marked can apply
    // them with its parser-bound renderer as `this`.
    Object.assign(this, {
      html: this.html,
      link: this.link,
      image: this.image,
    })
  }

  override html({ text }: Tokens.HTML | Tokens.Tag): string {
    return escapeHtml(text)
  }

  override link({ href, title, text, tokens, autolink }: Tokens.Link): string {
    const label = autolink ? escapeHtml(text) : this.parser.parseInline(tokens)
    const safe = isSafeUrl(href)
    if (!safe) return label
    const titleAttr = title ? ` title="${escapeHtml(title)}"` : ''
    const external = /^https?:/i.test(safe)
    const targetAttr = external ? ' target="_blank" rel="noopener noreferrer"' : ''
    return `<a href="${escapeHtml(safe)}"${titleAttr}${targetAttr}>${label}</a>`
  }

  override image({ href, title, text }: Tokens.Image): string {
    const safe = isSafeUrl(href, true)
    if (!safe) return escapeHtml(text || '')
    const titleAttr = title ? ` title="${escapeHtml(title)}"` : ''
    return `<img src="${escapeHtml(safe)}" alt="${escapeHtml(text || '')}"${titleAttr} loading="lazy">`
  }
}

const markdownParser = new Marked({
  gfm: true,
  breaks: true,
  renderer: new SafeRenderer(),
})

export function renderMarkdownHtml(source: string | null | undefined): string {
  if (!source) return ''
  const normalized = source.replace(/\r\n/g, '\n')
  const html = markdownParser.parse(normalized) as string
  return html
}
